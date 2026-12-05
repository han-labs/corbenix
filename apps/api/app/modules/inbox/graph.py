"""Durable Lossless Multimodal Inbox LangGraph + AsyncPostgresSaver HITL orchestration."""

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
import json
import logging
from typing import Any, TypedDict
import uuid
from zoneinfo import ZoneInfo

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings, get_settings
from app.core.db import AsyncSessionLocal, PSYCOPG_CONNECT_KWARGS, psycopg_dsn
from app.core.llm_router import LLMRouter, LLMRouterError
from app.core.telemetry import TraceContext, new_trace_id
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.approvals.service import ApprovalService
from app.modules.inbox import repository
from app.modules.inbox.guardrail import (
    classify_life_area,
    extract_urls,
    register_inbox_stub_rules,
    validate_and_normalize_extraction,
)
from app.modules.inbox.schemas import (
    CaptureExtractionResult,
    NormalizedCapturePlan,
)
from app.modules.memory.service import MemoryService
from app.modules.telemetry.service import TelemetryService

logger = logging.getLogger(__name__)

ApprovalNotifier = Callable[[PendingApprovalSchema], Awaitable[None]]

_approval_notifier: ApprovalNotifier | None = None


def set_approval_notifier(notifier: ApprovalNotifier | None) -> None:
    """Register an async callback notified once when a pending approval is created."""
    global _approval_notifier
    _approval_notifier = notifier


class InboxGraphState(TypedDict, total=False):
    raw_id: str
    thread_id: str
    user_id: str
    source_channel: str
    raw_text: str
    transcript_text: str | None
    image_context: str | None
    now_iso: str
    trace_id: str
    extraction: dict[str, Any] | None
    repair_attempts: int
    guardrail_ok: bool
    missing_anchors: list[str]
    normalized_plan: dict[str, Any] | None
    injection_blocked: bool
    created_task_ids: list[str]
    created_context_ids: list[str]
    pending_mutation: dict[str, Any] | None
    pending_approval_id: str | None
    hitl_decision: dict[str, Any] | None
    mutation_applied: bool
    processing_status: str
    summary_message: str
    error_message: str | None


def build_checkpointer_pool(database_url: str | None = None) -> AsyncConnectionPool:
    """Create a psycopg v3 AsyncConnectionPool configured for LangGraph AsyncPostgresSaver."""
    dsn = psycopg_dsn(database_url)
    return AsyncConnectionPool(
        conninfo=dsn,
        min_size=1,
        max_size=4,
        open=False,
        kwargs={**PSYCOPG_CONNECT_KWARGS, "row_factory": dict_row},
    )


@asynccontextmanager
async def open_postgres_checkpointer(
    database_url: str | None = None,
) -> AsyncIterator[AsyncPostgresSaver]:
    """Open a fresh `AsyncPostgresSaver` connection and run idempotent `.setup()`."""
    dsn = psycopg_dsn(database_url)
    async with AsyncPostgresSaver.from_conn_string(dsn) as checkpointer:
        await checkpointer.setup()
        yield checkpointer


def _combined_text(state: InboxGraphState) -> str:
    parts = [
        state.get("raw_text") or "",
        state.get("transcript_text") or "",
        state.get("image_context") or "",
    ]
    return "\n".join(p.strip() for p in parts if p and p.strip())


def _build_capture_summary(
    *,
    tasks_created: int,
    context_created: int,
    task_titles: list[str],
    injection_blocked: bool,
    unmatched_notes: list[str],
) -> str:
    parts: list[str] = []
    if tasks_created:
        preview = ", ".join(task_titles[:3])
        extra = f" (+{tasks_created - 3} việc nữa)" if tasks_created > 3 else ""
        parts.append(f"Đã ghi nhận {tasks_created} đầu việc: {preview}{extra}")
    if context_created:
        parts.append(f"Đã lưu {context_created} tài liệu/liên kết tham khảo")
    if injection_blocked:
        parts.append("Nội dung chuyển tiếp/lệnh lạ được lưu an toàn ở dạng văn bản để bạn tự xem xét")
    elif unmatched_notes:
        parts.append("Chưa tìm thấy đầu việc khớp để thay đổi nên giữ nguyên hiện trạng")
    return ". ".join(parts) + "." if parts else "Đã lưu vào hộp thư."


class InboxGraph:
    """LangGraph StateGraph implementing Zero-Drop extraction, 1-retry guardrail, and HITL."""

    def __init__(
        self,
        *,
        settings: Settings | None = None,
        router: LLMRouter | None = None,
        session_factory: async_sessionmaker[AsyncSession] = AsyncSessionLocal,
        approval_notifier: ApprovalNotifier | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._router = router or LLMRouter.from_settings(self._settings)
        register_inbox_stub_rules(self._router.llm)
        self._session_factory = session_factory
        self._approval_notifier = (
            approval_notifier if approval_notifier is not None else _approval_notifier
        )

    def _compile(self, checkpointer: AsyncPostgresSaver) -> Any:
        builder = StateGraph(InboxGraphState)
        builder.add_node("extract", self._node_extract)
        builder.add_node("validate_guardrail", self._node_validate_guardrail)
        builder.add_node("repair", self._node_repair)
        builder.add_node("fallback_raw_task", self._node_fallback_raw)
        builder.add_node("persist_captures", self._node_persist_captures)
        builder.add_node("prepare_hitl_approval", self._node_prepare_hitl_approval)
        builder.add_node("await_hitl_approval", self._node_await_hitl_approval)
        builder.add_node("apply_hitl_mutation", self._node_apply_hitl_mutation)

        builder.add_edge(START, "extract")
        builder.add_edge("extract", "validate_guardrail")
        builder.add_conditional_edges(
            "validate_guardrail",
            self._route_after_guardrail,
            {
                "persist": "persist_captures",
                "repair": "repair",
                "fallback": "fallback_raw_task",
            },
        )
        builder.add_edge("repair", "validate_guardrail")
        builder.add_edge("fallback_raw_task", END)
        builder.add_conditional_edges(
            "persist_captures",
            self._route_after_persist,
            {
                "hitl": "prepare_hitl_approval",
                "done": END,
            },
        )
        builder.add_edge("prepare_hitl_approval", "await_hitl_approval")
        builder.add_edge("await_hitl_approval", "apply_hitl_mutation")
        builder.add_edge("apply_hitl_mutation", END)
        return builder.compile(checkpointer=checkpointer)

    @staticmethod
    def _route_after_guardrail(state: InboxGraphState) -> str:
        if state.get("guardrail_ok"):
            return "persist"
        if state.get("repair_attempts", 0) < 1 and state.get("extraction") is not None:
            return "repair"
        return "fallback"

    @staticmethod
    def _route_after_persist(state: InboxGraphState) -> str:
        return "hitl" if state.get("pending_mutation") else "done"

    async def _node_extract(self, state: InboxGraphState) -> dict[str, Any]:
        user_id = uuid.UUID(state["user_id"])
        tz_name = self._settings.timezone
        now_dt = datetime.fromisoformat(state["now_iso"])
        now_vn = now_dt.astimezone(ZoneInfo(tz_name)).isoformat()

        async with self._session_factory() as session:
            existing = await repository.list_open_tasks_brief(session, user_id)
            existing_json = json.dumps(
                [
                    {
                        "id": str(t["id"]),
                        "title": t["title"],
                        "life_area": t["life_area"],
                    }
                    for t in existing
                ],
                ensure_ascii=False,
            )
            telemetry = TelemetryService(
                session, user_id=user_id, timezone=tz_name, budget_usd=self._settings.monthly_budget_usd
            )
            try:
                extracted = await self._router.complete_structured(
                    "inbox_capture",
                    {
                        "now_vn": now_vn,
                        "source_channel": state.get("source_channel", "web"),
                        "existing_tasks": existing_json,
                        "raw_text": state.get("raw_text") or "",
                        "transcript_text": state.get("transcript_text") or "",
                        "image_context": state.get("image_context") or "",
                    },
                    CaptureExtractionResult,
                    trace=TraceContext(
                        trace_id=state["trace_id"],
                        graph_name="inbox",
                        node_name="extract",
                    ),
                    recorder=telemetry,
                )
                await session.commit()
                return {
                    "extraction": extracted.model_dump(mode="json"),
                    "repair_attempts": 0,
                    "error_message": None,
                }
            except (LLMRouterError, Exception) as exc:
                await session.commit()
                logger.warning("Inbox extraction failed; will fail open: %s", exc)
                return {
                    "extraction": None,
                    "repair_attempts": 0,
                    "guardrail_ok": False,
                    "error_message": f"{type(exc).__name__}: {exc}",
                }

    async def _node_validate_guardrail(self, state: InboxGraphState) -> dict[str, Any]:
        raw_extraction = state.get("extraction")
        if raw_extraction is None:
            return {"guardrail_ok": False, "missing_anchors": ["LLM_ERROR"]}

        user_id = uuid.UUID(state["user_id"])
        now_dt = datetime.fromisoformat(state["now_iso"])
        async with self._session_factory() as session:
            existing = await repository.list_open_tasks_brief(session, user_id)

        parsed = CaptureExtractionResult.model_validate(raw_extraction)
        combined = _combined_text(state)
        plan, missing = validate_and_normalize_extraction(
            raw_text=combined,
            source_channel=state.get("source_channel", "web"),
            extraction=parsed,
            existing_tasks=existing,
            now_utc=now_dt,
            tz_name=self._settings.timezone,
        )
        if missing:
            return {
                "guardrail_ok": False,
                "missing_anchors": missing,
                "injection_blocked": plan.injection_blocked,
            }
        return {
            "guardrail_ok": True,
            "missing_anchors": [],
            "normalized_plan": plan.model_dump(mode="json"),
            "injection_blocked": plan.injection_blocked,
        }

    async def _node_repair(self, state: InboxGraphState) -> dict[str, Any]:
        attempt = state.get("repair_attempts", 0) + 1
        user_id = uuid.UUID(state["user_id"])
        tz_name = self._settings.timezone
        now_vn = datetime.fromisoformat(state["now_iso"]).astimezone(ZoneInfo(tz_name)).isoformat()

        async with self._session_factory() as session:
            telemetry = TelemetryService(
                session, user_id=user_id, timezone=tz_name, budget_usd=self._settings.monthly_budget_usd
            )
            try:
                repaired = await self._router.complete_structured(
                    "inbox_repair",
                    {
                        "now_vn": now_vn,
                        "source_channel": state.get("source_channel", "web"),
                        "missing_anchors": json.dumps(state.get("missing_anchors") or [], ensure_ascii=False),
                        "previous_json": json.dumps(state.get("extraction") or {}, ensure_ascii=False),
                        "raw_text": state.get("raw_text") or "",
                        "transcript_text": state.get("transcript_text") or "",
                        "image_context": state.get("image_context") or "",
                    },
                    CaptureExtractionResult,
                    trace=TraceContext(
                        trace_id=state["trace_id"],
                        graph_name="inbox",
                        node_name="repair",
                    ),
                    recorder=telemetry,
                )
                await session.commit()
                return {
                    "extraction": repaired.model_dump(mode="json"),
                    "repair_attempts": attempt,
                }
            except (LLMRouterError, Exception) as exc:
                await session.commit()
                logger.warning("Inbox guardrail repair failed; falling back to raw: %s", exc)
                return {
                    "extraction": None,
                    "repair_attempts": attempt,
                    "guardrail_ok": False,
                    "error_message": f"{type(exc).__name__}: {exc}",
                }

    async def _node_fallback_raw(self, state: InboxGraphState) -> dict[str, Any]:
        user_id = uuid.UUID(state["user_id"])
        raw_id = uuid.UUID(state["raw_id"])
        now_dt = datetime.fromisoformat(state["now_iso"])
        combined = _combined_text(state) or "(Tệp đính kèm từ hộp thư)"
        first_line = next((ln.strip() for ln in combined.splitlines() if ln.strip()), combined)
        title = first_line[:140] if first_line else "Mục cần xem lại từ hộp thư"

        created_tasks: list[str] = []
        created_contexts: list[str] = []

        async with self._session_factory() as session:
            tid = await repository.insert_inbox_task(
                session,
                user_id=user_id,
                raw_inbox_id=raw_id,
                title=title,
                description=combined,
                life_area=classify_life_area(combined),
                due_at=None,
                now=now_dt,
                inbox_unreviewed=True,
            )
            created_tasks.append(str(tid))

            urls = extract_urls(combined)
            if urls:
                telemetry = TelemetryService(session, user_id=user_id, timezone=self._settings.timezone)
                memory = MemoryService(session, self._router, user_id=user_id)
                for url in urls:
                    try:
                        ctx = await memory.add_context_item(
                            title=f"Liên kết đính kèm ({url[:80]})",
                            content=combined,
                            source_url=url,
                            life_area=classify_life_area(combined),
                            task_id=tid,
                            raw_inbox_id=raw_id,
                            recorder=telemetry,
                        )
                        created_contexts.append(str(ctx.id))
                    except Exception:
                        logger.warning("Context save skipped during fallback for URL %s", url)

            await repository.update_inbox_raw_status(
                session,
                raw_id=raw_id,
                user_id=user_id,
                processing_status="fallback_raw",
                error_message=state.get("error_message") or "Fallback raw capture",
            )
            await session.commit()

        return {
            "created_task_ids": created_tasks,
            "created_context_ids": created_contexts,
            "pending_mutation": None,
            "processing_status": "fallback_raw",
            "summary_message": (
                "Đã lưu nguyên văn vào hộp thư để bạn kiểm tra lại "
                "(bộ phân tích tạm gián đoạn, không bỏ sót dữ liệu)."
            ),
        }

    async def _node_persist_captures(self, state: InboxGraphState) -> dict[str, Any]:
        user_id = uuid.UUID(state["user_id"])
        raw_id = uuid.UUID(state["raw_id"])
        now_dt = datetime.fromisoformat(state["now_iso"])
        plan = NormalizedCapturePlan.model_validate(state["normalized_plan"])

        created_tasks: list[str] = []
        created_titles: list[str] = []
        created_contexts: list[str] = []

        async with self._session_factory() as session:
            for item in plan.tasks:
                tid = await repository.insert_inbox_task(
                    session,
                    user_id=user_id,
                    raw_inbox_id=raw_id,
                    title=item.title,
                    description=item.description,
                    life_area=item.life_area,
                    due_at=item.due_at,
                    now=now_dt,
                    inbox_unreviewed=True,
                )
                created_tasks.append(str(tid))
                created_titles.append(item.title)

            # Extra mutations beyond the first are recorded as unreviewed tasks so nothing drops
            for extra_mut in plan.mutations[1:]:
                tid = await repository.insert_inbox_task(
                    session,
                    user_id=user_id,
                    raw_inbox_id=raw_id,
                    title=extra_mut.summary_text[:500],
                    description="Yêu cầu thay đổi bổ sung cần bạn kiểm tra trực tiếp.",
                    life_area="work",
                    due_at=None,
                    now=now_dt,
                    inbox_unreviewed=True,
                )
                created_tasks.append(str(tid))
                created_titles.append(extra_mut.summary_text[:120])

            if plan.context_items:
                telemetry = TelemetryService(session, user_id=user_id, timezone=self._settings.timezone)
                memory = MemoryService(session, self._router, user_id=user_id)
                linked_task_id = uuid.UUID(created_tasks[0]) if len(created_tasks) == 1 else None
                for ctx_in in plan.context_items:
                    ctx = await memory.add_context_item(
                        title=ctx_in.title,
                        content=ctx_in.content,
                        source_url=ctx_in.source_url,
                        life_area=ctx_in.life_area,
                        task_id=linked_task_id,
                        raw_inbox_id=raw_id,
                        recorder=telemetry,
                    )
                    created_contexts.append(str(ctx.id))

            await repository.update_inbox_raw_status(
                session,
                raw_id=raw_id,
                user_id=user_id,
                processing_status="processed",
                error_message=None,
            )
            await session.commit()

        pending_mut = plan.mutations[0].model_dump(mode="json") if plan.mutations else None
        summary = _build_capture_summary(
            tasks_created=len(created_tasks),
            context_created=len(created_contexts),
            task_titles=created_titles,
            injection_blocked=plan.injection_blocked,
            unmatched_notes=plan.unmatched_mutation_notes,
        )
        return {
            "created_task_ids": created_tasks,
            "created_context_ids": created_contexts,
            "pending_mutation": pending_mut,
            "processing_status": "processed",
            "summary_message": summary,
        }

    async def _node_prepare_hitl_approval(self, state: InboxGraphState) -> dict[str, Any]:
        """Create `pending_approvals` and send notification ONCE before `interrupt()` node."""
        user_id = uuid.UUID(state["user_id"])
        now_dt = datetime.fromisoformat(state["now_iso"])
        mut = state["pending_mutation"]
        assert mut is not None

        async with self._session_factory() as session:
            approval_svc = ApprovalService(session, settings=self._settings, user_id=user_id)
            approval, created = await approval_svc.create_or_get_pending_for_thread(
                thread_id=state["thread_id"],
                action_type=mut["action_type"],
                target_task_id=uuid.UUID(mut["target_task_id"]),
                proposed_payload={
                    **dict(mut.get("proposed_payload") or {}),
                    "raw_inbox_id": state["raw_id"],
                },
                summary_text=mut["summary_text"],
                now_utc=now_dt,
            )
            await session.commit()

        if created and self._approval_notifier is not None:
            try:
                await self._approval_notifier(approval)
            except Exception:
                logger.exception("Failed sending approval prompt for %s", approval.id)

        prefix = state.get("summary_message", "")
        wait_msg = f"Đã tạo đề xuất chờ bạn duyệt: {mut['summary_text']}."
        combined_summary = f"{prefix} {wait_msg}".strip() if prefix and prefix != "Đã lưu vào hộp thư." else wait_msg
        return {
            "pending_approval_id": str(approval.id),
            "summary_message": combined_summary,
        }

    async def _node_await_hitl_approval(self, state: InboxGraphState) -> dict[str, Any]:
        """Pure interrupt node — ZERO side effects before `interrupt()` on re-execution."""
        decision = interrupt(
            {
                "approval_id": state.get("pending_approval_id"),
                "summary_text": state.get("summary_message"),
            }
        )
        return {"hitl_decision": decision}

    async def _node_apply_hitl_mutation(self, state: InboxGraphState) -> dict[str, Any]:
        decision = state.get("hitl_decision") or {}
        mut = state.get("pending_mutation")
        if decision.get("decision") != "approved" or not mut:
            return {"mutation_applied": False}

        user_id = uuid.UUID(state["user_id"])
        target_task_id = uuid.UUID(mut["target_task_id"])
        async with self._session_factory() as session:
            applied = await repository.apply_approved_task_mutation(
                session,
                user_id=user_id,
                action_type=mut["action_type"],
                target_task_id=target_task_id,
                proposed_payload=dict(mut.get("proposed_payload") or {}),
                now=datetime.now(UTC),
            )
            await session.commit()
        return {"mutation_applied": applied}

    async def run_capture(
        self,
        *,
        raw_id: uuid.UUID,
        user_id: uuid.UUID,
        source_channel: str,
        raw_text: str,
        transcript_text: str | None,
        image_context: str | None,
        now_utc: datetime,
        checkpointer: AsyncPostgresSaver | None = None,
    ) -> dict[str, Any]:
        """Execute capture graph up to completion or HITL `interrupt()`."""
        thread_id = f"inbox-{raw_id}"
        initial: InboxGraphState = {
            "raw_id": str(raw_id),
            "thread_id": thread_id,
            "user_id": str(user_id),
            "source_channel": source_channel,
            "raw_text": raw_text,
            "transcript_text": transcript_text,
            "image_context": image_context,
            "now_iso": now_utc.isoformat(),
            "trace_id": new_trace_id(),
        }
        config = {"configurable": {"thread_id": thread_id}}
        if checkpointer is not None:
            return await self._compile(checkpointer).ainvoke(initial, config=config)
        async with open_postgres_checkpointer(self._settings.database_url) as cp:
            return await self._compile(cp).ainvoke(initial, config=config)

    async def resume_approval(
        self,
        *,
        thread_id: str,
        approval_id: uuid.UUID,
        decision: str,
        source: str,
        checkpointer: AsyncPostgresSaver | None = None,
    ) -> dict[str, Any]:
        """Resume a paused `thread_id` via `Command(resume=...)` using Postgres checkpoints."""
        cmd = Command(
            resume={
                "approval_id": str(approval_id),
                "decision": decision,
                "source": source,
            }
        )
        config = {"configurable": {"thread_id": thread_id}}
        if checkpointer is not None:
            return await self._compile(checkpointer).ainvoke(cmd, config=config)
        async with open_postgres_checkpointer(self._settings.database_url) as cp:
            return await self._compile(cp).ainvoke(cmd, config=config)
