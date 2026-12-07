"""Planning data access (own module tables only)."""

from collections.abc import Sequence
from datetime import datetime
from typing import Any
import uuid

from sqlalchemy import select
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


async def get_task(session: AsyncSession, user_id: uuid.UUID, task_id: uuid.UUID) -> Task | None:
    return (await session.execute(
        select(Task).where(Task.id == task_id, Task.user_id == user_id)
    )).scalar_one_or_none()
