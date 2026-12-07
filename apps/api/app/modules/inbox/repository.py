"""Inbox data access: isolated raw commits, task creation, and scoped task queries.

Cross-module rule (INV-5): never imports another module's `models` or `repository`.
Queries against `tasks` use parameterized SQL targeting the current `user_id`.
"""

from datetime import datetime
from typing import Any
import uuid

from sqlalchemy import Boolean, DateTime, String, Text, bindparam, select, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.inbox.models import InboxRaw

_USER_PARAM = bindparam("user_id", type_=PG_UUID(as_uuid=True))
_TASK_ID_PARAM = bindparam("task_id", type_=PG_UUID(as_uuid=True))
_RAW_ID_PARAM = bindparam("raw_inbox_id", type_=PG_UUID(as_uuid=True))

_LIST_OPEN_TASKS_SQL = text(
    """
    SELECT id, title, life_area, status, due_at
    FROM tasks
    WHERE user_id = :user_id AND status = 'open' AND deleted_at IS NULL
    ORDER BY last_touched_at DESC, created_at DESC, id ASC
    LIMIT 100
    """
).bindparams(_USER_PARAM)

_INSERT_TASK_SQL = text(
    """
    INSERT INTO tasks (
        id, user_id, raw_inbox_id, title, description, life_area, status,
        due_at, is_important, inbox_unreviewed, last_touched_at
    )
    VALUES (
        :id, :user_id, :raw_inbox_id, :title, :description, :life_area, 'open',
        :due_at, false, :inbox_unreviewed, :now
    )
    RETURNING id
    """
).bindparams(
    bindparam("id", type_=PG_UUID(as_uuid=True)),
    _USER_PARAM,
    _RAW_ID_PARAM,
    bindparam("title", type_=String),
    bindparam("description", type_=Text),
    bindparam("life_area", type_=String),
    bindparam("due_at", type_=DateTime(timezone=True)),
    bindparam("inbox_unreviewed", type_=Boolean),
    bindparam("now", type_=DateTime(timezone=True)),
)

_DELETE_TASK_SQL = text(
    """
    UPDATE tasks
    SET deleted_at = :now, tier1_pinned_at = NULL, updated_at = :now
    WHERE id = :task_id AND user_id = :user_id AND deleted_at IS NULL
    RETURNING id
    """
).bindparams(_TASK_ID_PARAM, _USER_PARAM, bindparam("now", type_=DateTime(timezone=True)))


async def get_by_external_message_id(
    session: AsyncSession, user_id: uuid.UUID, external_message_id: str
) -> InboxRaw | None:
    stmt = select(InboxRaw).where(
        InboxRaw.user_id == user_id,
        InboxRaw.external_message_id == external_message_id,
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def create_inbox_raw(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    source_channel: str,
    raw_text: str,
    external_message_id: str | None = None,
    transcript_text: str | None = None,
    media_path: str | None = None,
    media_kind: str = "none",
    processing_status: str = "pending",
) -> tuple[InboxRaw, bool]:
    """Insert an `inbox_raw` row. Returns `(record, created)` handling duplicate message IDs."""
    if external_message_id:
        existing = await get_by_external_message_id(session, user_id, external_message_id)
        if existing is not None:
            return existing, False

    row = InboxRaw(
        user_id=user_id,
        source_channel=source_channel,
        external_message_id=external_message_id,
        raw_text=raw_text,
        transcript_text=transcript_text,
        media_path=media_path,
        media_kind=media_kind,
        processing_status=processing_status,
    )
    session.add(row)
    try:
        await session.flush()
        return row, True
    except IntegrityError:
        await session.rollback()
        if external_message_id:
            existing = (
                await session.execute(
                    select(InboxRaw).where(InboxRaw.external_message_id == external_message_id)
                )
            ).scalar_one_or_none()
            if existing is not None:
                return existing, False
        raise


async def get_inbox_raw(
    session: AsyncSession, user_id: uuid.UUID, raw_id: uuid.UUID
) -> InboxRaw | None:
    stmt = select(InboxRaw).where(InboxRaw.id == raw_id, InboxRaw.user_id == user_id)
    return (await session.execute(stmt)).scalar_one_or_none()


async def update_inbox_raw_status(
    session: AsyncSession,
    *,
    raw_id: uuid.UUID,
    user_id: uuid.UUID,
    processing_status: str,
    transcript_text: str | None = None,
    error_message: str | None = None,
) -> None:
    row = await get_inbox_raw(session, user_id, raw_id)
    if row is None:
        return
    row.processing_status = processing_status
    if transcript_text is not None:
        row.transcript_text = transcript_text
    row.error_message = error_message
    await session.flush()


async def list_expired_audio_rows(
    session: AsyncSession, cutoff: datetime, user_id: uuid.UUID | None = None
) -> list[InboxRaw]:
    stmt = select(InboxRaw).where(
        InboxRaw.media_kind == "audio",
        InboxRaw.media_path.is_not(None),
        InboxRaw.media_purged_at.is_(None),
        InboxRaw.created_at < cutoff,
    )
    if user_id is not None:
        stmt = stmt.where(InboxRaw.user_id == user_id)
    return list((await session.execute(stmt)).scalars())


async def mark_audio_purged(
    session: AsyncSession, raw_id: uuid.UUID, purged_at: datetime
) -> None:
    row = (await session.execute(select(InboxRaw).where(InboxRaw.id == raw_id))).scalar_one_or_none()
    if row is None:
        return
    row.media_path = None
    row.media_purged_at = purged_at
    await session.flush()


async def list_open_tasks_brief(
    session: AsyncSession, user_id: uuid.UUID
) -> list[dict[str, Any]]:
    rows = (await session.execute(_LIST_OPEN_TASKS_SQL, {"user_id": user_id})).mappings().all()
    return [dict(r) for r in rows]


async def insert_inbox_task(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    raw_inbox_id: uuid.UUID,
    title: str,
    description: str | None,
    life_area: str,
    due_at: datetime | None,
    now: datetime,
    inbox_unreviewed: bool = True,
) -> uuid.UUID:
    task_id = uuid.uuid4()
    res = await session.execute(
        _INSERT_TASK_SQL,
        {
            "id": task_id,
            "user_id": user_id,
            "raw_inbox_id": raw_inbox_id,
            "title": title[:500],
            "description": description,
            "life_area": life_area,
            "due_at": due_at,
            "inbox_unreviewed": inbox_unreviewed,
            "now": now,
        },
    )
    return res.scalar_one()


async def apply_approved_task_mutation(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    action_type: str,
    target_task_id: uuid.UUID,
    proposed_payload: dict[str, Any],
    now: datetime,
) -> bool:
    """Apply an explicitly approved task mutation idempotently."""
    if action_type == "delete_task":
        deleted = (
            await session.execute(
                _DELETE_TASK_SQL, {"task_id": target_task_id, "user_id": user_id, "now": now}
            )
        ).scalar_one_or_none()
        return deleted is not None

    updates: list[str] = ["last_touched_at = :now", "updated_at = :now"]
    params: dict[str, Any] = {"task_id": target_task_id, "user_id": user_id, "now": now}

    if "due_at" in proposed_payload:
        raw_due = proposed_payload["due_at"]
        due_val = datetime.fromisoformat(raw_due) if isinstance(raw_due, str) else raw_due
        updates.append("due_at = :due_at")
        params["due_at"] = due_val
    if proposed_payload.get("title"):
        updates.append("title = :title")
        params["title"] = str(proposed_payload["title"])[:500]
    if "description" in proposed_payload:
        updates.append("description = :description")
        params["description"] = proposed_payload["description"]
    if proposed_payload.get("life_area") in ("work", "study", "personal_project", "life"):
        updates.append("life_area = :life_area")
        params["life_area"] = proposed_payload["life_area"]
    if proposed_payload.get("status") in ("open", "done", "archived"):
        new_status = proposed_payload["status"]
        updates.append("status = :status")
        params["status"] = new_status
        if new_status == "done":
            updates.append("completed_at = COALESCE(completed_at, :now)")
        elif new_status == "open":
            updates.append("completed_at = NULL")

    stmt = text(
        f"UPDATE tasks SET {', '.join(updates)} "
        "WHERE id = :task_id AND user_id = :user_id AND deleted_at IS NULL RETURNING id"
    )
    updated = (await session.execute(stmt, params)).scalar_one_or_none()
    return updated is not None
