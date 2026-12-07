"""Approvals data access: atomic state transitions and expiry sweeps (own table only)."""

from datetime import datetime, timedelta
from typing import Any
import uuid

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.approvals.models import PendingApproval


async def get_approval(
    session: AsyncSession, user_id: uuid.UUID, approval_id: uuid.UUID
) -> PendingApproval | None:
    stmt = select(PendingApproval).where(
        PendingApproval.id == approval_id,
        PendingApproval.user_id == user_id,
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def get_active_by_thread(
    session: AsyncSession, user_id: uuid.UUID, thread_id: str
) -> PendingApproval | None:
    stmt = select(PendingApproval).where(
        PendingApproval.user_id == user_id,
        PendingApproval.thread_id == thread_id,
        PendingApproval.status.in_(("pending", "resolving")),
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def create_or_get_pending(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
    action_type: str,
    target_task_id: uuid.UUID | None,
    proposed_payload: dict[str, Any],
    summary_text: str,
    now: datetime,
    ttl_hours: int,
) -> tuple[PendingApproval, bool]:
    """Idempotently create a pending approval for `thread_id`."""
    existing = await get_active_by_thread(session, user_id, thread_id)
    if existing is not None:
        return existing, False

    row = PendingApproval(
        user_id=user_id,
        thread_id=thread_id,
        action_type=action_type,
        target_task_id=target_task_id,
        proposed_payload=proposed_payload,
        summary_text=summary_text,
        status="pending",
        expires_at=now + timedelta(hours=ttl_hours),
    )
    session.add(row)
    try:
        await session.flush()
        return row, True
    except IntegrityError:
        await session.rollback()
        existing = await get_active_by_thread(session, user_id, thread_id)
        if existing is not None:
            return existing, False
        raise


async def expire_stale_approvals(
    session: AsyncSession, now: datetime, user_id: uuid.UUID | None = None
) -> int:
    """Mark any pending approvals past `expires_at` as `expired`."""
    stmt = (
        update(PendingApproval)
        .where(
            PendingApproval.status == "pending",
            PendingApproval.expires_at <= now,
        )
        .values(status="expired", updated_at=now)
    )
    if user_id is not None:
        stmt = stmt.where(PendingApproval.user_id == user_id)
    res = await session.execute(stmt)
    return int(res.rowcount or 0)


async def list_active_approvals(
    session: AsyncSession, user_id: uuid.UUID, now: datetime
) -> list[PendingApproval]:
    """Lazily expire overdue items and return active non-expired pending approvals."""
    await expire_stale_approvals(session, now, user_id=user_id)
    stmt = (
        select(PendingApproval)
        .where(
            PendingApproval.user_id == user_id,
            PendingApproval.status.in_(("pending", "resolving")),
            PendingApproval.expires_at > now,
        )
        .order_by(PendingApproval.created_at.desc(), PendingApproval.id.asc())
    )
    return list((await session.execute(stmt)).scalars())


async def list_all_approvals(
    session: AsyncSession, user_id: uuid.UUID, now: datetime
) -> list[PendingApproval]:
    await expire_stale_approvals(session, now, user_id=user_id)
    stmt = (
        select(PendingApproval)
        .where(PendingApproval.user_id == user_id)
        .order_by(PendingApproval.created_at.desc(), PendingApproval.id.asc())
        .limit(100)
    )
    return list((await session.execute(stmt)).scalars())


async def claim_for_resolution(
    session: AsyncSession, user_id: uuid.UUID, approval_id: uuid.UUID, now: datetime
) -> PendingApproval | None:
    """Atomic claim: `pending -> resolving` only when unexpired."""
    stmt = (
        update(PendingApproval)
        .where(
            PendingApproval.id == approval_id,
            PendingApproval.user_id == user_id,
            PendingApproval.status == "pending",
            PendingApproval.expires_at > now,
        )
        .values(status="resolving", updated_at=now)
        .returning(PendingApproval)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def finalize_resolution(
    session: AsyncSession,
    user_id: uuid.UUID,
    approval_id: uuid.UUID,
    decision: str,
    source: str,
    now: datetime,
) -> PendingApproval | None:
    stmt = (
        update(PendingApproval)
        .where(
            PendingApproval.id == approval_id,
            PendingApproval.user_id == user_id,
            PendingApproval.status == "resolving",
        )
        .values(
            status=decision,
            resolved_at=now,
            resolved_via=source,
            updated_at=now,
        )
        .returning(PendingApproval)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def revert_failed_claim(
    session: AsyncSession, user_id: uuid.UUID, approval_id: uuid.UUID, now: datetime
) -> None:
    stmt = (
        update(PendingApproval)
        .where(
            PendingApproval.id == approval_id,
            PendingApproval.user_id == user_id,
            PendingApproval.status == "resolving",
        )
        .values(status="pending", updated_at=now)
    )
    await session.execute(stmt)
