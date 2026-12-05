"""ORM models for the inbox module."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, String, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class InboxRaw(TimestampUserMixin, Base):
    """Immutable raw capture record persisted before any LLM call."""

    __tablename__ = "inbox_raw"
    __table_args__ = (
        CheckConstraint(
            "source_channel IN ('telegram_text', 'telegram_voice', 'telegram_image', 'telegram_forward', 'web')",
            name="ck_inbox_raw_source_channel",
        ),
        CheckConstraint(
            "media_kind IN ('none', 'audio', 'image')",
            name="ck_inbox_raw_media_kind",
        ),
        CheckConstraint(
            "processing_status IN ('pending', 'processed', 'fallback_raw', 'failed')",
            name="ck_inbox_raw_processing_status",
        ),
        UniqueConstraint("external_message_id", name="uq_inbox_raw_external_message_id"),
    )

    source_channel: Mapped[str] = mapped_column(String(32), nullable=False)
    external_message_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default=text("''"))
    transcript_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    media_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    media_kind: Mapped[str] = mapped_column(
        String(16), nullable=False, default="none", server_default=text("'none'")
    )
    media_purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    processing_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", server_default=text("'pending'")
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
