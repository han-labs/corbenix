"""ORM models for the watchdog module (Phase 2 schema-ready)."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, String, Text, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class WatcherSession(TimestampUserMixin, Base):
    """Tracked local coding agent session (Codex / Antigravity) for Phase 2 Watchdog."""

    __tablename__ = "watcher_sessions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('running', 'waiting_approval', 'done', 'error', 'stalled')",
            name="ck_watcher_sessions_status",
        ),
        UniqueConstraint("user_id", "session_key", name="uq_watcher_sessions_user_session_key"),
    )

    tool_name: Mapped[str] = mapped_column(String(64), nullable=False)
    session_key: Mapped[str] = mapped_column(String(128), nullable=False)
    project_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="running", server_default=text("'running'")
    )
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_heartbeat_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_notified_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_notified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
