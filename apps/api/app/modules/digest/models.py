"""ORM models for daily tech digest items, vector dedup, grounding flags, and AI RSS whitelist."""

from datetime import date, datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class DigestSource(TimestampUserMixin, Base):
    """User-editable RSS/Blog/Changelog whitelist source for AI tech digest curation."""

    __tablename__ = "digest_sources"
    __table_args__ = (
        UniqueConstraint("user_id", "feed_url", name="uq_digest_sources_user_url"),
        CheckConstraint(
            "source_type IN ('rss', 'blog', 'changelog')",
            name="ck_digest_sources_type",
        ),
        Index("ix_digest_sources_user_enabled", "user_id", "enabled"),
    )

    name: Mapped[str] = mapped_column(String(128), nullable=False)
    feed_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    source_type: Mapped[str] = mapped_column(
        String(32), nullable=False, default="rss", server_default=text("'rss'")
    )
    enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    last_fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DigestItem(TimestampUserMixin, Base):
    """Curated daily technology digest entry with 3-day purge protection for saved items."""

    __tablename__ = "digest_items"
    __table_args__ = (
        UniqueConstraint("user_id", "source_url", name="uq_digest_items_user_url"),
        CheckConstraint(
            "category IN ('ai_models', 'engineering', 'big_tech', 'tooling')",
            name="ck_digest_items_category",
        ),
        Index("ix_digest_items_user_date", "user_id", "published_date"),
        Index("ix_digest_items_user_saved", "user_id", "is_saved"),
        Index(
            "ix_digest_items_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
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
    embedding: Mapped[list[float] | None] = mapped_column(Vector(768), nullable=True)
    citation_grounded: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    is_saved: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    is_read: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
