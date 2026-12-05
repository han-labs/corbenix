"""ORM models for the HITL approvals module."""

from datetime import datetime
from typing import Any
import uuid

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class PendingApproval(TimestampUserMixin, Base):
    """Durable HITL approval queue bound to a LangGraph thread_id."""

    __tablename__ = "pending_approvals"
    __table_args__ = (
        CheckConstraint(
            "action_type IN ('update_task', 'delete_task', 'reschedule_task')",
            name="ck_pending_approvals_action_type",
        ),
        CheckConstraint(
            "status IN ('pending', 'resolving', 'approved', 'rejected', 'expired')",
            name="ck_pending_approvals_status",
        ),
        CheckConstraint(
            "resolved_via IS NULL OR resolved_via IN ('telegram', 'web')",
            name="ck_pending_approvals_resolved_via",
        ),
        Index("ix_pending_approvals_target_task_id", "target_task_id"),
        Index("ix_pending_approvals_thread_id", "thread_id"),
        Index("ix_pending_approvals_status_expires_at", "status", "expires_at"),
        Index(
            "uq_pending_approvals_active_thread",
            "thread_id",
            unique=True,
            postgresql_where=text("status IN ('pending', 'resolving')"),
        ),
    )

    thread_id: Mapped[str] = mapped_column(String(128), nullable=False)
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_task_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("tasks.id", ondelete="SET NULL"),
        nullable=True,
    )
    proposed_payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", server_default=text("'pending'")
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now() + interval '24 hours'"),
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_via: Mapped[str | None] = mapped_column(String(32), nullable=True)
