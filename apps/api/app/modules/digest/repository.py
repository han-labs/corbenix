"""Digest data access: daily feed queries, save/read toggles, and 3-day purge (own table only)."""

from datetime import date
import uuid

from sqlalchemy import delete, distinct, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.digest.models import DigestItem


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
