"""ORM models for the watchdog module (Phase 2 schema-ready)."""

from datetime import datetime
import uuid

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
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


class WatchdogConfig(Base):
    """Per-user Watchdog Station monitoring & Telegram alert preferences (Contract v3.4)."""

    __tablename__ = "watchdog_configs"

    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        server_default=text("'00000000-0000-0000-0000-000000000001'::uuid"),
    )
    telegram_alerts_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    watch_codex: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    watch_antigravity: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    notify_done: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    notify_waiting_approval: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    notify_error: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    notify_stalled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    stall_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=8, server_default=text("8")
    )
    long_command_stall_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=20, server_default=text("20")
    )
    cooldown_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, default=300, server_default=text("300")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
