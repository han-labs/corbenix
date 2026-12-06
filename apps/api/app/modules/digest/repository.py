"""Digest data access: daily feed, AI sources whitelist, vector dedup, 3-day purge (own tables only)."""

from datetime import date, datetime
import uuid

from sqlalchemy import delete, distinct, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.digest.models import DigestItem, DigestSource

_MAX_SIM_IN_WINDOW_SQL = text(
    """
    SELECT COALESCE(MAX(1 - (embedding <=> CAST(:embedding AS vector))), 0.0) AS max_sim
    FROM digest_items
    WHERE user_id = :user_id
      AND embedding IS NOT NULL
      AND published_date >= :min_date
    """
)


def vector_literal(embedding: list[float]) -> str:
    """Format a float embedding into a pgvector literal."""
    return "[" + ",".join(f"{x:.8f}" for x in embedding) + "]"


async def get_by_id(
    session: AsyncSession, user_id: uuid.UUID, item_id: uuid.UUID
) -> DigestItem | None:
    stmt = select(DigestItem).where(DigestItem.id == item_id, DigestItem.user_id == user_id)
    return (await session.execute(stmt)).scalar_one_or_none()


async def get_by_url(
    session: AsyncSession, user_id: uuid.UUID, source_url: str
) -> DigestItem | None:
    stmt = select(DigestItem).where(
        DigestItem.user_id == user_id, DigestItem.source_url == source_url
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def list_source_urls(session: AsyncSession, user_id: uuid.UUID) -> list[str]:
    stmt = select(DigestItem.source_url).where(DigestItem.user_id == user_id)
    return list((await session.execute(stmt)).scalars())


async def max_cosine_similarity_in_window(
    session: AsyncSession,
    user_id: uuid.UUID,
    embedding: list[float],
    min_date: date,
) -> float:
    res = await session.execute(
        _MAX_SIM_IN_WINDOW_SQL,
        {
            "embedding": vector_literal(embedding),
            "user_id": user_id,
            "min_date": min_date,
        },
    )
    val = res.scalar_one_or_none()
    return float(val) if val is not None else 0.0


async def upsert_item(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    title: str,
    source_name: str,
    source_url: str,
    category: str,
    published_date: date,
    summary: str,
    key_takeaways: list[str],
    reader_content: str,
    embedding: list[float] | None = None,
    citation_grounded: bool = True,
    is_saved: bool = False,
    is_read: bool = False,
) -> DigestItem:
    existing = await get_by_url(session, user_id, source_url)
    if existing is not None:
        existing.title = title
        existing.source_name = source_name
        existing.category = category
        existing.published_date = published_date
        existing.summary = summary
        existing.key_takeaways = list(key_takeaways)
        existing.reader_content = reader_content
        existing.citation_grounded = citation_grounded
        if embedding is not None:
            existing.embedding = list(embedding)
        if is_saved:
            existing.is_saved = True
        if is_read:
            existing.is_read = True
        await session.flush()
        return existing

    row = DigestItem(
        user_id=user_id,
        title=title,
        source_name=source_name,
        source_url=source_url,
        category=category,
        published_date=published_date,
        summary=summary,
        key_takeaways=list(key_takeaways),
        reader_content=reader_content,
        embedding=list(embedding) if embedding is not None else None,
        citation_grounded=citation_grounded,
        is_saved=is_saved,
        is_read=is_read,
    )
    session.add(row)
    try:
        await session.flush()
        return row
    except IntegrityError:
        await session.rollback()
        existing = await get_by_url(session, user_id, source_url)
        if existing is not None:
            return existing
        raise


async def list_available_dates(
    session: AsyncSession, user_id: uuid.UUID, min_date: date
) -> list[date]:
    stmt = (
        select(distinct(DigestItem.published_date))
        .where(
            DigestItem.user_id == user_id,
            DigestItem.published_date >= min_date,
        )
        .order_by(DigestItem.published_date.desc())
    )
    return list((await session.execute(stmt)).scalars())


async def latest_published_date(session: AsyncSession, user_id: uuid.UUID) -> date | None:
    stmt = select(func.max(DigestItem.published_date)).where(DigestItem.user_id == user_id)
    return (await session.execute(stmt)).scalar_one_or_none()


async def count_saved(session: AsyncSession, user_id: uuid.UUID) -> int:
    stmt = select(func.count(DigestItem.id)).where(
        DigestItem.user_id == user_id, DigestItem.is_saved.is_(True)
    )
    return int((await session.execute(stmt)).scalar_one())


async def list_by_date(
    session: AsyncSession, user_id: uuid.UUID, target_date: date
) -> list[DigestItem]:
    stmt = (
        select(DigestItem)
        .where(DigestItem.user_id == user_id, DigestItem.published_date == target_date)
        .order_by(DigestItem.created_at.desc(), DigestItem.id.asc())
    )
    return list((await session.execute(stmt)).scalars())


async def list_saved(session: AsyncSession, user_id: uuid.UUID) -> list[DigestItem]:
    stmt = (
        select(DigestItem)
        .where(DigestItem.user_id == user_id, DigestItem.is_saved.is_(True))
        .order_by(DigestItem.published_date.desc(), DigestItem.created_at.desc(), DigestItem.id.asc())
    )
    return list((await session.execute(stmt)).scalars())


async def purge_unsaved_before(
    session: AsyncSession, cutoff_date: date, user_id: uuid.UUID | None = None
) -> int:
    """Delete unsaved digest entries strictly older than `cutoff_date`; never touch saved rows."""
    stmt = delete(DigestItem).where(
        DigestItem.is_saved.is_(False),
        DigestItem.published_date < cutoff_date,
    )
    if user_id is not None:
        stmt = stmt.where(DigestItem.user_id == user_id)
    res = await session.execute(stmt)
    return int(res.rowcount or 0)


# ------------------------------------------------------------------ DigestSource queries


async def list_sources(
    session: AsyncSession, user_id: uuid.UUID, *, enabled_only: bool = False
) -> list[DigestSource]:
    stmt = select(DigestSource).where(DigestSource.user_id == user_id)
    if enabled_only:
        stmt = stmt.where(DigestSource.enabled.is_(True))
    stmt = stmt.order_by(DigestSource.created_at.asc(), DigestSource.id.asc())
    return list((await session.execute(stmt)).scalars())


async def count_sources(session: AsyncSession, user_id: uuid.UUID) -> int:
    stmt = select(func.count(DigestSource.id)).where(DigestSource.user_id == user_id)
    return int((await session.execute(stmt)).scalar_one())


async def get_source(
    session: AsyncSession, user_id: uuid.UUID, source_id: uuid.UUID
) -> DigestSource | None:
    stmt = select(DigestSource).where(
        DigestSource.id == source_id, DigestSource.user_id == user_id
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def get_source_by_url(
    session: AsyncSession, user_id: uuid.UUID, feed_url: str
) -> DigestSource | None:
    stmt = select(DigestSource).where(
        DigestSource.user_id == user_id, DigestSource.feed_url == feed_url
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def upsert_source(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    name: str,
    feed_url: str,
    source_type: str = "rss",
    enabled: bool = True,
) -> DigestSource:
    existing = await get_source_by_url(session, user_id, feed_url)
    if existing is not None:
        existing.name = name
        existing.source_type = source_type
        existing.enabled = enabled
        await session.flush()
        return existing

    row = DigestSource(
        user_id=user_id,
        name=name,
        feed_url=feed_url,
        source_type=source_type,
        enabled=enabled,
    )
    session.add(row)
    try:
        await session.flush()
        return row
    except IntegrityError:
        await session.rollback()
        existing = await get_source_by_url(session, user_id, feed_url)
        if existing is not None:
            return existing
        raise


async def touch_source_fetched(
    session: AsyncSession, source: DigestSource, fetched_at: datetime
) -> None:
    source.last_fetched_at = fetched_at
    await session.flush()


async def delete_source(
    session: AsyncSession, user_id: uuid.UUID, source_id: uuid.UUID
) -> bool:
    row = await get_source(session, user_id, source_id)
    if row is None:
        return False
    await session.delete(row)
    await session.flush()
    return True
