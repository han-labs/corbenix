"""Planning data access (own module tables only)."""

from collections.abc import Sequence
from datetime import datetime
from typing import Any
import uuid

from sqlalchemy import and_, delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.planning import sql_engine
from app.modules.planning.models import Task


async def ranked_open_tasks(
    session: AsyncSession, user_id: uuid.UUID, now: datetime
) -> Sequence[Any]:
    return (await session.execute(
        sql_engine.RANKED_OPEN_TASKS, {"now": now, "user_id": user_id}
    )).mappings().all()


async def overload_days(
    session: AsyncSession, user_id: uuid.UUID, tz: str, threshold: int
) -> Sequence[Any]:
    return (await session.execute(
        sql_engine.OVERLOAD_DAYS, {"tz": tz, "user_id": user_id, "threshold": threshold}
    )).mappings().all()


async def stale_tasks(
    session: AsyncSession, user_id: uuid.UUID, now: datetime, days: int
) -> Sequence[Any]:
    return (await session.execute(
        sql_engine.STALE_TASKS, {"now": now, "user_id": user_id, "days": days}
    )).mappings().all()


async def count_completed_between(
    session: AsyncSession, user_id: uuid.UUID, start: datetime, end: datetime
) -> int:
    return int((await session.execute(
        sql_engine.COMPLETED_BETWEEN, {"user_id": user_id, "start": start, "end": end}
    )).scalar_one())


async def get_task(
    session: AsyncSession,
    user_id: uuid.UUID,
    task_id: uuid.UUID,
    *,
    include_deleted: bool = False,
) -> Task | None:
    stmt = select(Task).where(Task.id == task_id, Task.user_id == user_id)
    if not include_deleted:
        stmt = stmt.where(Task.deleted_at.is_(None))
    return (await session.execute(stmt)).scalar_one_or_none()


async def list_trashed_tasks(session: AsyncSession, user_id: uuid.UUID) -> list[Task]:
    stmt = (
        select(Task)
        .where(Task.user_id == user_id, Task.deleted_at.is_not(None))
        .order_by(Task.deleted_at.desc(), Task.id.asc())
    )
    return list((await session.execute(stmt)).scalars())


async def get_trashed_task(
    session: AsyncSession, user_id: uuid.UUID, task_id: uuid.UUID
) -> Task | None:
    stmt = select(Task).where(
        Task.id == task_id,
        Task.user_id == user_id,
        Task.deleted_at.is_not(None),
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def archive_old_done_tasks(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    cutoff_utc: datetime,
    now_utc: datetime,
) -> list[Task]:
    stmt = select(Task).where(
        Task.user_id == user_id,
        Task.deleted_at.is_(None),
        Task.status == "done",
        or_(
            Task.completed_at < cutoff_utc,
            and_(Task.completed_at.is_(None), Task.updated_at < cutoff_utc),
        ),
    )
    rows = list((await session.execute(stmt)).scalars())
    for row in rows:
        row.status = "archived"
        row.tier1_pinned_at = None
        row.updated_at = now_utc
    if rows:
        await session.flush()
    return rows


async def purge_expired_trash(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    cutoff_utc: datetime,
) -> int:
    res = await session.execute(
        delete(Task).where(
            Task.user_id == user_id,
            Task.deleted_at.is_not(None),
            Task.deleted_at < cutoff_utc,
        )
    )
    return int(res.rowcount or 0)


async def list_recently_completed(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    since_utc: datetime,
) -> list[Task]:
    stmt = (
        select(Task)
        .where(
            Task.user_id == user_id,
            Task.deleted_at.is_(None),
            Task.status.in_(("done", "archived")),
            or_(
                Task.completed_at >= since_utc,
                and_(Task.completed_at.is_(None), Task.updated_at >= since_utc),
            ),
        )
        .order_by(Task.completed_at.desc().nulls_last(), Task.updated_at.desc())
    )
    return list((await session.execute(stmt)).scalars())
