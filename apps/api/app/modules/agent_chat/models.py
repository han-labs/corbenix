"""SQLAlchemy ORM models for Liod multi-turn chat, rolling summaries, and long-term user memories."""

from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    CheckConstraint,
    Float,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampUserMixin


class AgentChatMessage(TimestampUserMixin, Base):
    """Single user or assistant turn persisted under a scoped `thread_id`."""

    __tablename__ = "agent_chat_messages"
    __table_args__ = (
        CheckConstraint(
            "role IN ('user', 'assistant')",
            name="ck_agent_chat_messages_role",
        ),
        Index(
            "ix_agent_chat_messages_user_thread_created",
            "user_id",
            "thread_id",
            "created_at",
        ),
    )

    thread_id: Mapped[str] = mapped_column(String(128), nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    approval_ids: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    model: Mapped[str | None] = mapped_column(String(128), nullable=True)
    latency_ms: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )


class UserMemory(TimestampUserMixin, Base):
    """Cross-channel (Web + Telegram) durable long-term user memory with 768-d embedding."""

    __tablename__ = "user_memories"
    __table_args__ = (
        CheckConstraint(
            "category IN ('project', 'preference', 'habit', 'fact', 'priority_rule')",
            name="ck_user_memories_category",
        ),
        CheckConstraint(
            "source IN ('web_chat', 'telegram', 'manual')",
            name="ck_user_memories_source",
        ),
        UniqueConstraint("user_id", "memory_key", name="uq_user_memories_user_key"),
        Index("ix_user_memories_user_category", "user_id", "category"),
        Index(
            "ix_user_memories_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    category: Mapped[str] = mapped_column(String(32), nullable=False)
    memory_key: Mapped[str] = mapped_column(String(128), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(
        String(32), nullable=False, default="web_chat", server_default=text("'web_chat'")
    )
    confidence: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.9, server_default=text("0.9")
    )
    embedding: Mapped[list[float] | None] = mapped_column(Vector(768), nullable=True)


class AgentChatSummary(TimestampUserMixin, Base):
    """Rolling compressed summary of older chat messages per `(user_id, thread_id)`."""

    __tablename__ = "agent_chat_summaries"
    __table_args__ = (
        UniqueConstraint("user_id", "thread_id", name="uq_agent_chat_summaries_user_thread"),
    )

    thread_id: Mapped[str] = mapped_column(String(128), nullable=False)
    summary_text: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=text("''")
    )
    summarized_message_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )


class AgentChatThread(TimestampUserMixin, Base):
    """Durable web chat thread metadata (`thread_id != 'telegram'`); LTM stays shared per user."""

    __tablename__ = "agent_chat_threads"
    __table_args__ = (
        UniqueConstraint("user_id", "thread_id", name="uq_agent_chat_threads_user_thread"),
        Index("ix_agent_chat_threads_user_updated", "user_id", "updated_at"),
    )

    thread_id: Mapped[str] = mapped_column(String(128), nullable=False)
    title: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
        default="Cuộc trò chuyện mới",
        server_default=text("'Cuộc trò chuyện mới'"),
    )
