"""Async SQLAlchemy repository for Liod chat message persistence."""

from datetime import UTC, datetime, timedelta
from typing import Any
import uuid

from sqlalchemy import case, delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agent_chat.models import AgentChatMessage


async def append_message(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
    role: str,
    content: str,
    tool_calls: list[dict[str, Any]] | None = None,
    approval_ids: list[str] | None = None,
    provider: str | None = None,
    model: str | None = None,
    latency_ms: int = 0,
    created_at: datetime | None = None,
) -> AgentChatMessage:
    now = created_at or datetime.now(UTC)
    row = AgentChatMessage(
        user_id=user_id,
        thread_id=thread_id,
        role=role,
        content=content,
        tool_calls=list(tool_calls or []),
        approval_ids=list(approval_ids or []),
        provider=provider,
        model=model,
        latency_ms=max(0, int(latency_ms)),
        created_at=now,
        updated_at=now,
    )
    session.add(row)
    await session.flush()
    return row


async def list_messages(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
    limit: int = 30,
) -> list[AgentChatMessage]:
    role_order_desc = case((AgentChatMessage.role == "assistant", 1), else_=0)
    subq = (
        select(AgentChatMessage)
        .where(
            AgentChatMessage.user_id == user_id,
            AgentChatMessage.thread_id == thread_id,
        )
        .order_by(
            AgentChatMessage.created_at.desc(),
            role_order_desc.desc(),
            AgentChatMessage.id.desc(),
        )
        .limit(max(1, limit))
        .subquery()
    )
    # Return chronologically (oldest -> newest) with user strictly before assistant on identical timestamps
    role_order_asc = case((subq.c.role == "user", 0), else_=1)
    stmt = select(AgentChatMessage).from_statement(
        select(subq).order_by(subq.c.created_at.asc(), role_order_asc.asc(), subq.c.id.asc())
    )
    return list((await session.execute(stmt)).scalars())


async def clear_thread(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
) -> int:
    res = await session.execute(
        delete(AgentChatMessage).where(
            AgentChatMessage.user_id == user_id,
            AgentChatMessage.thread_id == thread_id,
        )
    )
    return int(res.rowcount or 0)
