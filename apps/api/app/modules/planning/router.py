"""Authenticated Planning, Dashboard, and Daily Rhythm REST endpoints."""

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
import inspect
import logging
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.llm_router import LLMRouter
from app.core.security import require_bearer_auth
from app.modules.agent_config.service import AgentConfigService
from app.modules.memory.schemas import ContextItemSchema
from app.modules.memory.service import MemoryService
from app.modules.planning import repository as planning_repo
from app.modules.planning.models import Task
from app.modules.planning.rhythm_service import RhythmService
from app.modules.planning.schemas import (
    DashboardAlertsSchema,
    DashboardResponseSchema,
    LifeAreaLiteral,
    OverloadDaySchema,
    RhythmPreviewSchema,
    TaskCreateRequest,
    TaskStatusLiteral,
    TaskSummarySchema,
    TaskUpdateRequest,
    TaskWithContextSchema,
    Tier2BucketSchema,
    TrashedTaskSchema,
    TrashListResponseSchema,
)
from app.modules.planning.service import LIFE_AREAS, TRASH_RETENTION_DAYS, PlanningService
from app.modules.telemetry.service import TelemetryService
from app.modules.watchdog.service import WatchdogService

logger = logging.getLogger(__name__)

PendingApprovalsProvider = Callable[..., Awaitable[list[dict[str, Any]]]]
_pending_approvals_provider: PendingApprovalsProvider | None = None


def set_pending_approvals_provider(provider: PendingApprovalsProvider | None) -> None:
    """Bind an async provider returning pending approvals for Dashboard Zone 4 (used by T-004)."""
    global _pending_approvals_provider
    _pending_approvals_provider = provider


async def _resolve_pending_approvals(
    session: AsyncSession, user_id: uuid.UUID
) -> list[dict[str, Any]]:
    if _pending_approvals_provider is None:
        return []
    sig = inspect.signature(_pending_approvals_provider)
    positional = [
        p
        for p in sig.parameters.values()
        if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)
    ]
    if len(positional) >= 2:
        return await _pending_approvals_provider(session, user_id)
    if len(positional) == 1:
        return await _pending_approvals_provider(session)
    return await _pending_approvals_provider()


def _task_to_schema(task: Task) -> TaskSummarySchema:
    return TaskSummarySchema(
        id=task.id,
        raw_inbox_id=task.raw_inbox_id,
        title=task.title,
        description=task.description,
        life_area=task.life_area,  # type: ignore[arg-type]
        status=task.status,  # type: ignore[arg-type]
        due_at=task.due_at,
        is_important=task.is_important,
        tier1_pinned_at=task.tier1_pinned_at,
        inbox_unreviewed=task.inbox_unreviewed,
        first_step=task.first_step,
        last_touched_at=task.last_touched_at,
        completed_at=task.completed_at,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


async def _load_tasks_map(
    session: AsyncSession, user_id: uuid.UUID, task_ids: set[uuid.UUID]
) -> dict[uuid.UUID, Task]:
    if not task_ids:
        return {}
    rows = (
        await session.execute(
            select(Task).where(
                Task.user_id == user_id,
                Task.id.in_(task_ids),
                Task.deleted_at.is_(None),
            )
        )
    ).scalars()
    return {row.id: row for row in rows}


async def _assemble_context_pack(
    session: AsyncSession,
    settings: Settings,
    user_id: uuid.UUID,
    task: Task,
) -> list[ContextItemSchema]:
    query = f"{task.title} {task.description or ''}".strip()
    if not query:
        return []
    try:
        telemetry = TelemetryService(session, user_id=user_id)
        runtime_cfg = await AgentConfigService(
            session, settings=settings, user_id=user_id
        ).build_runtime_llm_config()
        llm_router = LLMRouter.from_runtime_config(runtime_cfg, recorder=telemetry)
        memory_svc = MemoryService(session, llm_router, user_id=user_id)
        hits = await memory_svc.hybrid_search(query, top_k=3, recorder=telemetry)
        return [
            ContextItemSchema(
                id=hit.item_id,
                title=hit.title,
                content=hit.content,
                source_url=hit.source_url,
                life_area=hit.life_area,  # type: ignore[arg-type]
                score=hit.score,
            )
            for hit in hits
        ]
    except Exception:
        logger.warning("Context Pack lookup degraded gracefully for task %s", task.id, exc_info=True)
        return []


router = APIRouter(
    prefix="/api/v1",
    tags=["planning"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.get("/dashboard", response_model=DashboardResponseSchema)
async def get_dashboard(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DashboardResponseSchema:
    """Return full 4-zone Dashboard payload matching Contract v1.0 & apps/web."""
    user_id = settings.corbenix_default_user_id
    now = datetime.now(UTC)

    thresholds = await AgentConfigService(
        session, settings=settings, user_id=user_id
    ).get_thresholds()
    planning_svc = PlanningService(session, user_id=user_id, timezone=settings.timezone)
    ws = await planning_svc.get_two_tier_workspace(
        now,
        overload_threshold=thresholds.overload_threshold,
        stale_days=thresholds.stale_days_threshold,
    )

    # Hydrate complete ORM rows in one batch so ADV-T002-01 & status/completed_at/updated_at match TaskSummary.
    all_ids: set[uuid.UUID] = {t.id for t in ws.tier1} | {t.id for t in ws.stale_tasks}
    for area in LIFE_AREAS:
        all_ids.update(t.id for t in ws.tier2[area].items)
    for ov in ws.overload_days:
        all_ids.update(ov.task_ids)

    task_map = await _load_tasks_map(session, user_id, all_ids)

    tier1_items: list[TaskWithContextSchema] = []
    for summary in ws.tier1:
        orm_task = task_map.get(summary.id)
        if orm_task is None:
            continue
        base_schema = _task_to_schema(orm_task)
        context_pack = await _assemble_context_pack(session, settings, user_id, orm_task)
        tier1_items.append(
            TaskWithContextSchema(**base_schema.model_dump(), context_pack=context_pack)
        )

    tier2_payload: dict[LifeAreaLiteral, Tier2BucketSchema] = {}
    for area in LIFE_AREAS:
        group = ws.tier2[area]
        items = [
            _task_to_schema(task_map[t.id])
            for t in group.items
            if t.id in task_map
        ]
        tier2_payload[area] = Tier2BucketSchema(count=group.count, items=items)  # type: ignore[index]

    overload_payload = [
        OverloadDaySchema(
            date=ov.date,
            task_count=ov.count,
            task_titles=[task_map[tid].title for tid in ov.task_ids if tid in task_map],
        )
        for ov in ws.overload_days
    ]
    stale_payload = [
        _task_to_schema(task_map[t.id])
        for t in ws.stale_tasks
        if t.id in task_map
    ]

    watchdog_state = await WatchdogService(session, user_id=user_id).get_state()
    approvals = await _resolve_pending_approvals(session, user_id)

    await session.commit()

    return DashboardResponseSchema(
        watchdog=watchdog_state,
        tier1=tier1_items,
        tier1_overflow_count=ws.tier1_overflow_count,
        alerts=DashboardAlertsSchema(
            overload_days=overload_payload,
            stale_tasks=stale_payload,
            completed_today=ws.completed_today,
            open_total=ws.open_total,
        ),
        tier2=tier2_payload,
        pending_approvals=approvals,
    )


@router.post("/tasks", response_model=TaskSummarySchema, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TaskSummarySchema:
    """Create a manual Web UI task directly (no HITL friction per PO A2)."""
    now = datetime.now(UTC)
    due_at = payload.due_at
    if due_at is not None and due_at.tzinfo is None:
        due_at = due_at.replace(tzinfo=UTC)

    task = Task(
        user_id=settings.corbenix_default_user_id,
        title=payload.title,
        description=payload.description,
        life_area=payload.life_area,
        status=payload.status,
        due_at=due_at,
        is_important=payload.is_important,
        tier1_pinned_at=now if (payload.tier1_pinned and payload.status != "done") else None,
        inbox_unreviewed=False,
        first_step=payload.first_step,
        last_touched_at=now,
        completed_at=now if payload.status == "done" else None,
    )
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return _task_to_schema(task)


@router.get("/tasks", response_model=list[TaskSummarySchema])
async def list_tasks(
    status_filter: TaskStatusLiteral | None = Query(default=None, alias="status"),
    life_area: LifeAreaLiteral | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[TaskSummarySchema]:
    """List active (non-deleted) tasks scoped to the configured user."""
    stmt = select(Task).where(
        Task.user_id == settings.corbenix_default_user_id,
        Task.deleted_at.is_(None),
    )
    if status_filter is not None:
        stmt = stmt.where(Task.status == status_filter)
    if life_area is not None:
        stmt = stmt.where(Task.life_area == life_area)
    stmt = stmt.order_by(Task.due_at.asc().nulls_last(), Task.created_at.asc(), Task.id.asc())
    rows = list((await session.execute(stmt)).scalars())
    return [_task_to_schema(row) for row in rows]


@router.get("/tasks/trash", response_model=TrashListResponseSchema)
async def list_trashed_tasks(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TrashListResponseSchema:
    """List soft-deleted tasks currently waiting in the 7-day Trash."""
    rows = await planning_repo.list_trashed_tasks(
        session, settings.corbenix_default_user_id
    )
    items = [
        TrashedTaskSchema(
            id=row.id,
            title=row.title,
            life_area=row.life_area,  # type: ignore[arg-type]
            status=row.status,  # type: ignore[arg-type]
            due_at=row.due_at,
            deleted_at=row.deleted_at,  # type: ignore[arg-type]
            purge_at=row.deleted_at + timedelta(days=TRASH_RETENTION_DAYS),  # type: ignore[operator]
        )
        for row in rows
        if row.deleted_at is not None
    ]
    return TrashListResponseSchema(retention_days=TRASH_RETENTION_DAYS, items=items)


@router.get("/tasks/{task_id}", response_model=TaskWithContextSchema)
async def get_task(
    task_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TaskWithContextSchema:
    """Fetch a single non-deleted task with its dynamically assembled Context Pack."""
    user_id = settings.corbenix_default_user_id
    task = (
        await session.execute(
            select(Task).where(
                Task.id == task_id,
                Task.user_id == user_id,
                Task.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    context_pack = await _assemble_context_pack(session, settings, user_id, task)
    await session.commit()
    return TaskWithContextSchema(**_task_to_schema(task).model_dump(), context_pack=context_pack)


@router.post("/tasks/{task_id}/restore", response_model=TaskSummarySchema)
async def restore_trashed_task(
    task_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TaskSummarySchema:
    """Restore a soft-deleted task from the 7-day Trash back onto the board."""
    user_id = settings.corbenix_default_user_id
    task = await planning_repo.get_trashed_task(session, user_id, task_id)
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found in trash.")
    now = datetime.now(UTC)
    task.deleted_at = None
    task.last_touched_at = now
    task.updated_at = now
    await session.commit()
    await session.refresh(task)
    return _task_to_schema(task)


@router.patch("/tasks/{task_id}", response_model=TaskSummarySchema)
async def update_task(
    task_id: uuid.UUID,
    payload: TaskUpdateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TaskSummarySchema:
    """Partially update a non-deleted task via manual Web UI CRUD."""
    user_id = settings.corbenix_default_user_id
    task = (
        await session.execute(
            select(Task).where(
                Task.id == task_id,
                Task.user_id == user_id,
                Task.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")

    now = datetime.now(UTC)
    fields = payload.model_fields_set

    if "title" in fields and payload.title is not None:
        task.title = payload.title
    if "description" in fields:
        task.description = payload.description
    if "life_area" in fields and payload.life_area is not None:
        task.life_area = payload.life_area
    if "due_at" in fields:
        due = payload.due_at
        if due is not None and due.tzinfo is None:
            due = due.replace(tzinfo=UTC)
        task.due_at = due
    if "is_important" in fields and payload.is_important is not None:
        task.is_important = payload.is_important
    if "tier1_pinned" in fields and payload.tier1_pinned is not None:
        task.tier1_pinned_at = now if payload.tier1_pinned else None
    if "inbox_unreviewed" in fields and payload.inbox_unreviewed is not None:
        task.inbox_unreviewed = payload.inbox_unreviewed
    if "first_step" in fields:
        task.first_step = payload.first_step
    if "status" in fields and payload.status is not None:
        task.status = payload.status
        if payload.status == "done":
            task.completed_at = task.completed_at or now
            task.tier1_pinned_at = None
        elif payload.status in ("open", "in_progress"):
            task.completed_at = None

    task.last_touched_at = now
    await session.commit()
    await session.refresh(task)
    return _task_to_schema(task)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: uuid.UUID,
    permanent: bool = Query(default=False),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Soft-delete a task to 7-day Trash by default, or hard-delete when `permanent=true`."""
    user_id = settings.corbenix_default_user_id
    stmt = select(Task).where(Task.id == task_id, Task.user_id == user_id)
    if not permanent:
        stmt = stmt.where(Task.deleted_at.is_(None))
    task = (await session.execute(stmt)).scalar_one_or_none()
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")

    if permanent:
        await session.delete(task)
    else:
        now = datetime.now(UTC)
        task.deleted_at = now
        task.tier1_pinned_at = None
        task.updated_at = now
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/rhythm/preview", response_model=RhythmPreviewSchema)
async def preview_daily_rhythm(
    kind: Literal["morning", "evening"] = Query(default="morning"),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RhythmPreviewSchema:
    """Deterministic preview of the 08:00 Morning Briefing or 21:30 Evening Wrap-up."""
    rhythm = RhythmService(
        session, user_id=settings.corbenix_default_user_id, timezone=settings.timezone
    )
    return await rhythm.build_preview(kind)
