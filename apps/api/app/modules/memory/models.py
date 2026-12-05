"""ORM models for the memory / context module."""

from typing import Any
import uuid

from pgvector.sqlalchemy import Vector
from sqlalchemy import CheckConstraint, ForeignKey, Index, String, Text, text
from sqlalchemy.dialects.postgresql import TSVECTOR, UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class ContextItem(TimestampUserMixin, Base):
    """Long-term note, URL, or knowledge reference assembled into Context Packs."""

    __tablename__ = "context_items"
    __table_args__ = (
        CheckConstraint(
            "life_area IN ('work', 'study', 'personal_project', 'life')",
            name="ck_context_items_life_area",
        ),
        Index("ix_context_items_raw_inbox_id", "raw_inbox_id"),
        Index("ix_context_items_task_id", "task_id"),
        Index("ix_context_items_search_tsv", "search_tsv", postgresql_using="gin"),
        Index(
            "ix_context_items_embedding_hnsw",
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
    task_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("tasks.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default=text("''"))
    source_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    life_area: Mapped[str] = mapped_column(
        String(32), nullable=False, default="work", server_default=text("'work'")
    )
    search_tsv: Mapped[Any] = mapped_column(TSVECTOR, nullable=True)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(768), nullable=True)
