"""Add Telegram quick config and tool integrations JSONB to `agent_configs`.

Revision ID: 0004_agent_integrations_and_digest_3d
Revises: 0003_digest_reader_and_saved
Create Date: 2026-12-06
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0004_agent_integ_digest_3d"
down_revision: str | Sequence[str] | None = "0003_digest_reader_and_saved"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "agent_configs",
        sa.Column("telegram_enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "agent_configs",
        sa.Column("telegram_bot_token_encrypted", sa.Text(), nullable=True),
    )
    op.add_column(
        "agent_configs",
        sa.Column("telegram_chat_id", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "agent_configs",
        sa.Column(
            "tool_integrations",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("agent_configs", "tool_integrations")
    op.drop_column("agent_configs", "telegram_chat_id")
    op.drop_column("agent_configs", "telegram_bot_token_encrypted")
    op.drop_column("agent_configs", "telegram_enabled")
