"""Persistence for agent traces and LLM usage logs."""

from datetime import datetime
from decimal import Decimal
import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.telemetry import LLMCallRecord
from app.modules.telemetry.models import AgentTrace, LlmUsageLog


async def insert_call(session: AsyncSession, user_id: uuid.UUID, record: LLMCallRecord) -> None:
    """Insert one trace span + one usage log row (flushed, not committed)."""
    session.add(AgentTrace(
        user_id=user_id,
        trace_id=record.trace_id,
        span_id=record.span_id,
        parent_span_id=record.parent_span_id,
        graph_name=record.graph_name,
        node_name=record.node_name,
        prompt_name=record.prompt_name,
        prompt_version=record.prompt_version,
        prompt_hash=record.prompt_hash,
        status=record.status,
        latency_ms=max(0, record.latency_ms),
        trace_metadata={**record.metadata, "provider": record.provider, "model": record.model},
    ))
    session.add(LlmUsageLog(
        user_id=user_id,
        trace_id=record.trace_id,
        provider=record.provider,
        model=record.model,
        tokens_in=max(0, record.tokens_in),
        tokens_out=max(0, record.tokens_out),
        estimated_cost_usd=record.estimated_cost_usd,
    ))
    await session.flush()


async def sum_cost_between(
    session: AsyncSession, user_id: uuid.UUID, start: datetime, end: datetime
) -> Decimal:
    stmt = select(func.coalesce(func.sum(LlmUsageLog.estimated_cost_usd), 0)).where(
        LlmUsageLog.user_id == user_id,
        LlmUsageLog.created_at >= start,
        LlmUsageLog.created_at < end,
    )
    return Decimal((await session.execute(stmt)).scalar_one())


async def list_traces(
    session: AsyncSession, user_id: uuid.UUID, limit: int = 50, trace_id: str | None = None
) -> list[AgentTrace]:
    stmt = select(AgentTrace).where(AgentTrace.user_id == user_id)
    if trace_id:
        stmt = stmt.where(AgentTrace.trace_id == trace_id)
    stmt = stmt.order_by(AgentTrace.created_at.desc(), AgentTrace.id.desc()).limit(limit)
    return list((await session.execute(stmt)).scalars())


async def count_traces(
    session: AsyncSession, user_id: uuid.UUID, trace_id: str | None = None
) -> int:
    stmt = select(func.count(AgentTrace.id)).where(AgentTrace.user_id == user_id)
    if trace_id:
        stmt = stmt.where(AgentTrace.trace_id == trace_id)
    return int((await session.execute(stmt)).scalar_one())


async def list_traces_paged(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    page: int = 1,
    page_size: int = 15,
    trace_id: str | None = None,
) -> list[AgentTrace]:
    stmt = select(AgentTrace).where(AgentTrace.user_id == user_id)
    if trace_id:
        stmt = stmt.where(AgentTrace.trace_id == trace_id)
    offset = max(0, (page - 1) * page_size)
    stmt = (
        stmt.order_by(AgentTrace.created_at.desc(), AgentTrace.id.desc())
        .offset(offset)
        .limit(page_size)
    )
    return list((await session.execute(stmt)).scalars())


async def list_usage(
    session: AsyncSession, user_id: uuid.UUID, trace_id: str
) -> list[LlmUsageLog]:
    stmt = select(LlmUsageLog).where(
        LlmUsageLog.user_id == user_id, LlmUsageLog.trace_id == trace_id
    ).order_by(LlmUsageLog.created_at, LlmUsageLog.id)
    return list((await session.execute(stmt)).scalars())
