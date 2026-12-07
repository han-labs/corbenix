"""ORM model for persisted per-user Agent configuration & backup failover providers."""

from typing import Any

from sqlalchemy import (
    Boolean,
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


class AgentConfig(TimestampUserMixin, Base):
    """Persisted LLM routing, backup failover list, voice/embedding, and assistant settings."""

    __tablename__ = "agent_configs"
    __table_args__ = (
        UniqueConstraint("user_id", name="uq_agent_configs_user_id"),
        CheckConstraint(
            "primary_provider IN ('gemini', 'groq', 'openrouter', 'openai_compatible', 'stub')",
            name="ck_agent_configs_primary_provider",
        ),
        CheckConstraint(
            "stt_provider IN ('groq', 'stub')",
            name="ck_agent_configs_stt_provider",
        ),
        CheckConstraint(
            "embedding_provider IN ('gemini', 'stub')",
            name="ck_agent_configs_embedding_provider",
        ),
        CheckConstraint(
            "response_style IN ('concise', 'balanced', 'detailed')",
            name="ck_agent_configs_response_style",
        ),
        CheckConstraint(
            "language IN ('vi', 'en')",
            name="ck_agent_configs_language",
        ),
        Index("ix_agent_configs_updated_at", "updated_at"),
    )

    primary_provider: Mapped[str] = mapped_column(
        String(32), nullable=False, default="stub", server_default=text("'stub'")
    )
    primary_model: Mapped[str] = mapped_column(
        String(128), nullable=False, default="stub-rules-v1", server_default=text("'stub-rules-v1'")
    )
    primary_base_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    primary_api_key_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)

    backup_providers: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )

    stt_provider: Mapped[str] = mapped_column(
        String(32), nullable=False, default="stub", server_default=text("'stub'")
    )
    stt_model: Mapped[str] = mapped_column(
        String(128), nullable=False, default="whisper-large-v3", server_default=text("'whisper-large-v3'")
    )
    stt_api_key_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)

    embedding_provider: Mapped[str] = mapped_column(
        String(32), nullable=False, default="stub", server_default=text("'stub'")
    )
    embedding_model: Mapped[str] = mapped_column(
        String(128), nullable=False, default="text-embedding-004", server_default=text("'text-embedding-004'")
    )

    temperature: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.2, server_default=text("0.2")
    )
    timeout_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, default=25, server_default=text("25")
    )
    max_retries: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default=text("1")
    )

    response_style: Mapped[str] = mapped_column(
        String(32), nullable=False, default="concise", server_default=text("'concise'")
    )
    language: Mapped[str] = mapped_column(
        String(8), nullable=False, default="vi", server_default=text("'vi'")
    )

    require_hitl_for_mutations: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    auto_extract_brain_dump: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    auto_generate_first_step: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    overload_threshold: Mapped[int] = mapped_column(
        Integer, nullable=False, default=3, server_default=text("3")
    )
    stale_days_threshold: Mapped[int] = mapped_column(
        Integer, nullable=False, default=5, server_default=text("5")
    )
    morning_briefing_time: Mapped[str] = mapped_column(
        String(5), nullable=False, default="08:00", server_default=text("'08:00'")
    )
    evening_wrapup_time: Mapped[str] = mapped_column(
        String(5), nullable=False, default="21:30", server_default=text("'21:30'")
    )
    monthly_budget_usd: Mapped[float] = mapped_column(
        Float, nullable=False, default=5.0, server_default=text("5.0")
    )
    custom_instructions: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=text("''")
    )

    telegram_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    telegram_bot_token_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    telegram_chat_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tool_integrations: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
