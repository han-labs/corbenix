"""Add `agent_chat_threads` table for multi-thread Web Liod conversations.

Revision ID: 0010_liod_chat_threads
Revises: 0009_watchdog_prefs
Create Date: 2026-12-07
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0010_liod_chat_threads"
down_revision: str | Sequence[str] | None = "0009_watchdog_prefs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "agent_chat_threads",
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
            "title",
            sa.String(length=120),
            server_default=sa.text("'Cuộc trò chuyện mới'"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "thread_id", name="uq_agent_chat_threads_user_thread"),
    )
    op.create_index(
        "ix_agent_chat_threads_user_id",
        "agent_chat_threads",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_agent_chat_threads_user_updated",
        "agent_chat_threads",
        ["user_id", "updated_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_agent_chat_threads_user_updated", table_name="agent_chat_threads")
    op.drop_index("ix_agent_chat_threads_user_id", table_name="agent_chat_threads")
    op.drop_table("agent_chat_threads")
