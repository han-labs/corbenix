"""Add `user_memories` (pgvector 768d HNSW) and `agent_chat_summaries` for Liod 3-tier memory.

Revision ID: 0007_liod_memory_summaries
Revises: 0006_agent_chat_sessions
Create Date: 2026-12-07
"""

from collections.abc import Sequence

from alembic import op
from pgvector.sqlalchemy import Vector
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0007_liod_memory_summaries"
down_revision: str | Sequence[str] | None = "0006_agent_chat_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "user_memories",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("'00000000-0000-0000-0000-000000000001'::uuid"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("memory_key", sa.String(length=128), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column(
            "source",
            sa.String(length=32),
            server_default=sa.text("'web_chat'"),
            nullable=False,
        ),
        sa.Column(
            "confidence",
            sa.Float(),
            server_default=sa.text("0.9"),
            nullable=False,
        ),
        sa.Column("embedding", Vector(768), nullable=True),
        sa.CheckConstraint(
            "category IN ('project', 'preference', 'habit', 'fact', 'priority_rule')",
            name="ck_user_memories_category",
        ),
        sa.CheckConstraint(
            "source IN ('web_chat', 'telegram', 'manual')",
            name="ck_user_memories_source",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "memory_key", name="uq_user_memories_user_key"),
    )
    op.create_index("ix_user_memories_user_id", "user_memories", ["user_id"], unique=False)
    op.create_index(
        "ix_user_memories_user_category",
        "user_memories",
        ["user_id", "category"],
        unique=False,
    )
    op.create_index(
        "ix_user_memories_embedding_hnsw",
        "user_memories",
        ["embedding"],
        unique=False,
        postgresql_using="hnsw",
        postgresql_with={"m": 16, "ef_construction": 64},
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )

    op.create_table(
        "agent_chat_summaries",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("'00000000-0000-0000-0000-000000000001'::uuid"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("thread_id", sa.String(length=128), nullable=False),
        sa.Column(
            "summary_text",
            sa.Text(),
            server_default=sa.text("''"),
            nullable=False,
        ),
        sa.Column(
            "summarized_message_count",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "thread_id", name="uq_agent_chat_summaries_user_thread"),
    )
    op.create_index(
        "ix_agent_chat_summaries_user_id",
        "agent_chat_summaries",
        ["user_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_agent_chat_summaries_user_id", table_name="agent_chat_summaries")
    op.drop_table("agent_chat_summaries")
    op.drop_index("ix_user_memories_embedding_hnsw", table_name="user_memories")
    op.drop_index("ix_user_memories_user_category", table_name="user_memories")
    op.drop_index("ix_user_memories_user_id", table_name="user_memories")
    op.drop_table("user_memories")
