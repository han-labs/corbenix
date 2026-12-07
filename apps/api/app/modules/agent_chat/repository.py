"""Async SQLAlchemy repository for Liod chat messages, rolling summaries & long-term memories."""

from datetime import UTC, datetime
from typing import Any
import uuid

from sqlalchemy import case, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agent_chat.models import (
    AgentChatMessage,
    AgentChatSummary,
    AgentChatThread,
    UserMemory,
)

TELEGRAM_THREAD_ID = "telegram"
DEFAULT_THREAD_TITLE = "Cuộc trò chuyện mới"
MAIN_DEFAULT_THREAD_TITLE = "Cuộc trò chuyện chính"
_DEFAULT_THREAD_TITLES = frozenset({"", "Cuộc trò chuyện mới", "New conversation"})


def derive_thread_title(raw_text: str | None, max_len: int = 60) -> str:
    """Build a single-line human title capped at `max_len` characters from user text."""
    cleaned = " ".join((raw_text or "").strip().split())
    if not cleaned:
        return DEFAULT_THREAD_TITLE
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 1].rstrip() + "…"


def _format_preview(raw_text: str | None, max_len: int = 120) -> str:
    cleaned = " ".join((raw_text or "").strip().split())
    if not cleaned:
        return ""
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 1].rstrip() + "…"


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


async def get_thread(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
) -> AgentChatThread | None:
    stmt = select(AgentChatThread).where(
        AgentChatThread.user_id == user_id,
        AgentChatThread.thread_id == thread_id,
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def create_thread(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    title: str | None = None,
    thread_id: str | None = None,
) -> AgentChatThread:
    tid = (thread_id or f"chat-{uuid.uuid4().hex[:10]}").strip()
    if tid.lower() == TELEGRAM_THREAD_ID:
        raise ValueError("Telegram thread cannot be created via Web threads API.")
    clean_title = (title or "").strip()[:120] or DEFAULT_THREAD_TITLE
    now = datetime.now(UTC)
    row = AgentChatThread(
        user_id=user_id,
        thread_id=tid,
        title=clean_title,
        created_at=now,
        updated_at=now,
    )
    session.add(row)
    await session.flush()
    return row


async def touch_or_create_thread(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
    first_user_message: str | None = None,
    now: datetime | None = None,
) -> AgentChatThread | None:
    """Create or bump a non-Telegram web thread and auto-title if still default."""
    tid = (thread_id or "default").strip() or "default"
    if tid.lower() == TELEGRAM_THREAD_ID:
        return None
    ts = now or datetime.now(UTC)
    existing = await get_thread(session, user_id=user_id, thread_id=tid)
    has_msg = bool(first_user_message and first_user_message.strip())

    if existing is None:
        if has_msg:
            title = derive_thread_title(first_user_message, 60)
        elif tid == "default":
            title = MAIN_DEFAULT_THREAD_TITLE
        else:
            title = DEFAULT_THREAD_TITLE
        row = AgentChatThread(
            user_id=user_id,
            thread_id=tid,
            title=title,
            created_at=ts,
            updated_at=ts,
        )
        session.add(row)
        await session.flush()
        return row

    if (existing.title or "").strip() in _DEFAULT_THREAD_TITLES and has_msg:
        existing.title = derive_thread_title(first_user_message, 60)
    existing.updated_at = max(existing.updated_at, ts) if existing.updated_at else ts
    await session.flush()
    return existing


async def backfill_legacy_web_threads(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> bool:
    """Ensure any pre-migration web thread present in `agent_chat_messages` gets metadata."""
    existing_ids = set(
        (
            await session.execute(
                select(AgentChatThread.thread_id).where(
                    AgentChatThread.user_id == user_id,
                    AgentChatThread.thread_id != TELEGRAM_THREAD_ID,
                )
            )
        ).scalars()
    )
    msg_bounds = (
        await session.execute(
            select(
                AgentChatMessage.thread_id,
                func.min(AgentChatMessage.created_at),
                func.max(AgentChatMessage.updated_at),
            )
            .where(
                AgentChatMessage.user_id == user_id,
                AgentChatMessage.thread_id != TELEGRAM_THREAD_ID,
            )
            .group_by(AgentChatMessage.thread_id)
        )
    ).all()
    missing = [(tid, min_c, max_u) for tid, min_c, max_u in msg_bounds if tid not in existing_ids]
    if not missing:
        return False

    missing_ids = [tid for tid, _min_c, _max_u in missing]
    first_user_rows = (
        await session.execute(
            select(AgentChatMessage.thread_id, AgentChatMessage.content)
            .where(
                AgentChatMessage.user_id == user_id,
                AgentChatMessage.thread_id.in_(missing_ids),
                AgentChatMessage.role == "user",
            )
            .distinct(AgentChatMessage.thread_id)
            .order_by(
                AgentChatMessage.thread_id,
                AgentChatMessage.created_at.asc(),
                AgentChatMessage.id.asc(),
            )
        )
    ).all()
    first_user_map = {tid: content for tid, content in first_user_rows}
    now = datetime.now(UTC)

    for tid, min_c, max_u in missing:
        first_msg = first_user_map.get(tid)
        if first_msg and first_msg.strip():
            title = derive_thread_title(first_msg, 60)
        elif tid == "default":
            title = MAIN_DEFAULT_THREAD_TITLE
        else:
            title = DEFAULT_THREAD_TITLE
        session.add(
            AgentChatThread(
                user_id=user_id,
                thread_id=tid,
                title=title,
                created_at=min_c or now,
                updated_at=max_u or min_c or now,
            )
        )
    await session.flush()
    return True


async def list_threads_with_stats(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> tuple[list[dict[str, Any]], bool]:
    """List non-Telegram web threads ordered by `updated_at DESC` with message stats."""
    backfilled = await backfill_legacy_web_threads(session, user_id=user_id)
    threads = list(
        (
            await session.execute(
                select(AgentChatThread)
                .where(
                    AgentChatThread.user_id == user_id,
                    AgentChatThread.thread_id != TELEGRAM_THREAD_ID,
                )
                .order_by(
                    AgentChatThread.updated_at.desc(),
                    AgentChatThread.created_at.desc(),
                )
            )
        ).scalars()
    )
    if not threads:
        return [], backfilled

    count_rows = (
        await session.execute(
            select(AgentChatMessage.thread_id, func.count(AgentChatMessage.id))
            .where(
                AgentChatMessage.user_id == user_id,
                AgentChatMessage.thread_id != TELEGRAM_THREAD_ID,
            )
            .group_by(AgentChatMessage.thread_id)
        )
    ).all()
    counts = {tid: int(cnt) for tid, cnt in count_rows}

    role_order_desc = case((AgentChatMessage.role == "assistant", 1), else_=0)
    latest_rows = (
        await session.execute(
            select(AgentChatMessage.thread_id, AgentChatMessage.content)
            .where(
                AgentChatMessage.user_id == user_id,
                AgentChatMessage.thread_id != TELEGRAM_THREAD_ID,
            )
            .distinct(AgentChatMessage.thread_id)
            .order_by(
                AgentChatMessage.thread_id,
                AgentChatMessage.created_at.desc(),
                role_order_desc.desc(),
                AgentChatMessage.id.desc(),
            )
        )
    ).all()
    previews = {tid: _format_preview(content, 120) for tid, content in latest_rows}

    items = [
        {
            "thread_id": row.thread_id,
            "title": row.title,
            "message_count": counts.get(row.thread_id, 0),
            "last_message_preview": previews.get(row.thread_id, ""),
            "created_at": row.created_at,
            "updated_at": row.updated_at,
        }
        for row in threads
    ]
    return items, backfilled


async def delete_thread_cascade(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
) -> tuple[bool, int]:
    """Delete thread metadata, messages, and rolling summaries while preserving `user_memories`."""
    deleted_messages = await clear_thread(
        session, user_id=user_id, thread_id=thread_id
    )
    res_thread = await session.execute(
        delete(AgentChatThread).where(
            AgentChatThread.user_id == user_id,
            AgentChatThread.thread_id == thread_id,
        )
    )
    deleted_threads = int(res_thread.rowcount or 0)
    return (deleted_threads > 0 or deleted_messages > 0), deleted_messages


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
