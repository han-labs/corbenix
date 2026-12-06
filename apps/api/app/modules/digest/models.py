"""ORM model for daily tech digest items and saved reading archive."""

from datetime import date
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class DigestItem(TimestampUserMixin, Base):
    """Curated daily technology digest entry with 7-day purge protection for saved items."""

    __tablename__ = "digest_items"
    __table_args__ = (
        UniqueConstraint("user_id", "source_url", name="uq_digest_items_user_url"),
        CheckConstraint(
            "category IN ('ai_models', 'engineering', 'big_tech', 'tooling')",
            name="ck_digest_items_category",
        ),
        Index("ix_digest_items_user_date", "user_id", "published_date"),
        Index("ix_digest_items_user_saved", "user_id", "is_saved"),
    )

    title: Mapped[str] = mapped_column(String(500), nullable=False)
    source_name: Mapped[str] = mapped_column(String(128), nullable=False)
    source_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    category: Mapped[str] = mapped_column(
        String(32), nullable=False, default="engineering", server_default=text("'engineering'")
    )
    published_date: Mapped[date] = mapped_column(Date, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    key_takeaways: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    reader_content: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=text("''")
    )
    is_saved: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    is_read: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
