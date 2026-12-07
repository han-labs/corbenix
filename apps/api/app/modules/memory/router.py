"""Authenticated Memory / Context REST endpoints matching Contract v1.0."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.llm_router import LLMRouter
from app.core.security import require_bearer_auth
from app.modules.memory.models import ContextItem
from app.modules.memory.schemas import ContextItemCreateRequest, ContextItemSchema
from app.modules.memory.service import MemoryService
from app.modules.telemetry.service import TelemetryService

router = APIRouter(
    prefix="/api/v1/context-items",
    tags=["memory"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.post("", response_model=ContextItemSchema, status_code=status.HTTP_201_CREATED)
async def create_context_item(
    payload: ContextItemCreateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ContextItemSchema:
    """Create a context item with a 768-d embedding for hybrid retrieval."""
    user_id = settings.corbenix_default_user_id
    telemetry = TelemetryService(session, user_id=user_id)
    llm_router = LLMRouter.from_settings(settings, recorder=telemetry)
    service = MemoryService(session, llm_router, user_id=user_id)
    item = await service.add_context_item(
        title=payload.title,
        content=payload.content,
        source_url=payload.source_url,
        life_area=payload.life_area,
        task_id=payload.task_id,
        raw_inbox_id=payload.raw_inbox_id,
        recorder=telemetry,
    )
    await session.commit()
    await session.refresh(item)
    return ContextItemSchema(
        id=item.id,
        raw_inbox_id=item.raw_inbox_id,
        task_id=item.task_id,
        title=item.title,
        content=item.content,
        source_url=item.source_url,
        life_area=item.life_area,  # type: ignore[arg-type]
        score=None,
        created_at=item.created_at,
    )


@router.get("", response_model=list[ContextItemSchema])
async def search_or_list_context_items(
    q: str | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=50),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[ContextItemSchema]:
    """Run Vietnamese Hybrid Search (`q`) or list recent context items."""
    user_id = settings.corbenix_default_user_id
    if q is not None and q.strip():
        telemetry = TelemetryService(session, user_id=user_id)
        llm_router = LLMRouter.from_settings(settings, recorder=telemetry)
        service = MemoryService(session, llm_router, user_id=user_id)
        hits = await service.hybrid_search(q.strip(), top_k=limit, recorder=telemetry)
        await session.commit()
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

    rows = (
        await session.execute(
            select(ContextItem)
            .where(ContextItem.user_id == user_id)
            .order_by(ContextItem.created_at.desc(), ContextItem.id)
            .limit(limit)
        )
    ).scalars()
    return [
        ContextItemSchema(
            id=row.id,
            raw_inbox_id=row.raw_inbox_id,
            task_id=row.task_id,
            title=row.title,
            content=row.content,
            source_url=row.source_url,
            life_area=row.life_area,  # type: ignore[arg-type]
            score=None,
            created_at=row.created_at,
        )
        for row in rows
    ]
