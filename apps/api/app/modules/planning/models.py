"""ORM models for the planning module."""

from datetime import datetime
from typing import Any
import uuid

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import TSVECTOR, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class Task(TimestampUserMixin, Base):
    """Task item displayed across deterministic Tier-1 and 100% Tier-2 ledgers."""

    __tablename__ = "tasks"
    __table_args__ = (
        CheckConstraint(
            "life_area IN ('work', 'study', 'personal_project', 'life')",
            name="ck_tasks_life_area",
        ),
        CheckConstraint(
            "status IN ('open', 'in_progress', 'done', 'archived')",
            name="ck_tasks_status",
        ),
        Index("ix_tasks_raw_inbox_id", "raw_inbox_id"),
        Index("ix_tasks_due_at", "due_at"),
        Index("ix_tasks_status_life_area", "status", "life_area"),
        Index("ix_tasks_user_deleted_at", "user_id", "deleted_at"),
        Index("ix_tasks_search_tsv", "search_tsv", postgresql_using="gin"),
        Index(
            "ix_tasks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    raw_inbox_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("inbox_raw.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    life_area: Mapped[str] = mapped_column(
        String(32), nullable=False, default="work", server_default=text("'work'")
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="open", server_default=text("'open'")
    )
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_important: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    tier1_pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    inbox_unreviewed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    first_step: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_touched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    search_tsv: Mapped[Any] = mapped_column(TSVECTOR, nullable=True)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(768), nullable=True)
