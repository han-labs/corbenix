"""Async SQLAlchemy repository for Liod chat messages, rolling summaries & long-term memories."""

from datetime import UTC, datetime
from typing import Any
import uuid

from sqlalchemy import case, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agent_chat.models import AgentChatMessage, AgentChatSummary, UserMemory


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


async def count_messages(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
) -> int:
    stmt = select(func.count(AgentChatMessage.id)).where(
        AgentChatMessage.user_id == user_id,
        AgentChatMessage.thread_id == thread_id,
    )
    return int((await session.execute(stmt)).scalar_one() or 0)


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
    role_order_asc = case((subq.c.role == "user", 0), else_=1)
    stmt = select(AgentChatMessage).from_statement(
        select(subq).order_by(subq.c.created_at.asc(), role_order_asc.asc(), subq.c.id.asc())
    )
    return list((await session.execute(stmt)).scalars())


async def list_messages_slice(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
    offset: int,
    limit: int,
) -> list[AgentChatMessage]:
    role_order_asc = case((AgentChatMessage.role == "user", 0), else_=1)
    stmt = (
        select(AgentChatMessage)
        .where(
            AgentChatMessage.user_id == user_id,
            AgentChatMessage.thread_id == thread_id,
        )
        .order_by(
            AgentChatMessage.created_at.asc(),
            role_order_asc.asc(),
            AgentChatMessage.id.asc(),
        )
        .offset(max(0, offset))
        .limit(max(1, limit))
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
    await session.execute(
        delete(AgentChatSummary).where(
            AgentChatSummary.user_id == user_id,
            AgentChatSummary.thread_id == thread_id,
        )
    )
    return int(res.rowcount or 0)


async def get_summary(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
) -> AgentChatSummary | None:
    stmt = select(AgentChatSummary).where(
        AgentChatSummary.user_id == user_id,
        AgentChatSummary.thread_id == thread_id,
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def upsert_summary(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
    summary_text: str,
    summarized_message_count: int,
) -> AgentChatSummary:
    existing = await get_summary(session, user_id=user_id, thread_id=thread_id)
    now = datetime.now(UTC)
    if existing is not None:
        existing.summary_text = summary_text
        existing.summarized_message_count = max(0, int(summarized_message_count))
        existing.updated_at = now
        await session.flush()
        return existing

    row = AgentChatSummary(
        user_id=user_id,
        thread_id=thread_id,
        summary_text=summary_text,
        summarized_message_count=max(0, int(summarized_message_count)),
        created_at=now,
        updated_at=now,
    )
    session.add(row)
    await session.flush()
    return row


async def list_user_memories(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    category: str | None = None,
    limit: int = 100,
) -> list[UserMemory]:
    stmt = select(UserMemory).where(UserMemory.user_id == user_id)
    if category is not None:
        stmt = stmt.where(UserMemory.category == category)
    stmt = stmt.order_by(UserMemory.updated_at.desc(), UserMemory.created_at.desc()).limit(
        max(1, limit)
    )
    return list((await session.execute(stmt)).scalars())


async def upsert_user_memory(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    category: str,
    memory_key: str,
    content: str,
    source: str,
    confidence: float,
    embedding: list[float] | None,
) -> UserMemory:
    stmt = select(UserMemory).where(
        UserMemory.user_id == user_id,
        UserMemory.memory_key == memory_key,
    )
    existing = (await session.execute(stmt)).scalar_one_or_none()
    now = datetime.now(UTC)
    if existing is not None:
        existing.category = category
        existing.content = content
        existing.source = source
        existing.confidence = float(confidence)
        if embedding is not None:
            existing.embedding = embedding
        existing.updated_at = now
        await session.flush()
        return existing

    row = UserMemory(
        user_id=user_id,
        category=category,
        memory_key=memory_key,
        content=content,
        source=source,
        confidence=float(confidence),
        embedding=embedding,
        created_at=now,
        updated_at=now,
    )
    session.add(row)
    await session.flush()
    return row


async def delete_user_memory(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    memory_id: uuid.UUID,
) -> bool:
    res = await session.execute(
        delete(UserMemory).where(
            UserMemory.id == memory_id,
            UserMemory.user_id == user_id,
        )
    )
    return int(res.rowcount or 0) > 0
