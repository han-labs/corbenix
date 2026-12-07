"""Add Trello `in_progress` task status and `agent_configs` table.

Revision ID: 0002_trello_and_agent_config
Revises: 0001_initial_schema
Create Date: 2026-12-05
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_trello_and_agent_config"
down_revision: str | Sequence[str] | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_tasks_status", "tasks", type_="check")
    op.create_check_constraint(
        "ck_tasks_status",
        "tasks",
        "status IN ('open', 'in_progress', 'done', 'archived')",
    )

    op.create_table(
        "agent_configs",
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
        sa.Column(
            "primary_provider",
            sa.String(length=32),
            server_default=sa.text("'stub'"),
            nullable=False,
        ),
        sa.Column(
            "primary_model",
            sa.String(length=128),
            server_default=sa.text("'stub-rules-v1'"),
            nullable=False,
        ),
        sa.Column("primary_base_url", sa.String(length=512), nullable=True),
        sa.Column("primary_api_key_encrypted", sa.Text(), nullable=True),
        sa.Column(
            "backup_providers",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "stt_provider",
            sa.String(length=32),
            server_default=sa.text("'stub'"),
            nullable=False,
        ),
        sa.Column(
            "stt_model",
            sa.String(length=128),
            server_default=sa.text("'whisper-large-v3'"),
            nullable=False,
        ),
        sa.Column("stt_api_key_encrypted", sa.Text(), nullable=True),
        sa.Column(
            "embedding_provider",
            sa.String(length=32),
            server_default=sa.text("'stub'"),
            nullable=False,
        ),
        sa.Column(
            "embedding_model",
            sa.String(length=128),
            server_default=sa.text("'text-embedding-004'"),
            nullable=False,
        ),
        sa.Column("temperature", sa.Float(), server_default=sa.text("0.2"), nullable=False),
        sa.Column("timeout_seconds", sa.Integer(), server_default=sa.text("25"), nullable=False),
        sa.Column("max_retries", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column(
            "response_style",
            sa.String(length=32),
            server_default=sa.text("'concise'"),
            nullable=False,
        ),
        sa.Column("language", sa.String(length=8), server_default=sa.text("'vi'"), nullable=False),
        sa.Column(
            "require_hitl_for_mutations",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column(
            "auto_extract_brain_dump",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column(
            "auto_generate_first_step",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column("overload_threshold", sa.Integer(), server_default=sa.text("3"), nullable=False),
        sa.Column(
            "stale_days_threshold", sa.Integer(), server_default=sa.text("5"), nullable=False
        ),
        sa.Column(
            "morning_briefing_time",
            sa.String(length=5),
            server_default=sa.text("'08:00'"),
            nullable=False,
        ),
        sa.Column(
            "evening_wrapup_time",
            sa.String(length=5),
            server_default=sa.text("'21:30'"),
            nullable=False,
        ),
        sa.Column("monthly_budget_usd", sa.Float(), server_default=sa.text("5.0"), nullable=False),
        sa.Column(
            "custom_instructions", sa.Text(), server_default=sa.text("''"), nullable=False
        ),
        sa.CheckConstraint(
            "primary_provider IN ('gemini', 'groq', 'openrouter', 'openai_compatible', 'stub')",
            name="ck_agent_configs_primary_provider",
        ),
        sa.CheckConstraint(
            "stt_provider IN ('groq', 'stub')",
            name="ck_agent_configs_stt_provider",
        ),
        sa.CheckConstraint(
            "embedding_provider IN ('gemini', 'stub')",
            name="ck_agent_configs_embedding_provider",
        ),
        sa.CheckConstraint(
            "response_style IN ('concise', 'balanced', 'detailed')",
            name="ck_agent_configs_response_style",
        ),
        sa.CheckConstraint(
            "language IN ('vi', 'en')",
            name="ck_agent_configs_language",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", name="uq_agent_configs_user_id"),
    )
    op.create_index("ix_agent_configs_user_id", "agent_configs", ["user_id"], unique=False)
    op.create_index("ix_agent_configs_updated_at", "agent_configs", ["updated_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_agent_configs_updated_at", table_name="agent_configs")
    op.drop_index("ix_agent_configs_user_id", table_name="agent_configs")
    op.drop_table("agent_configs")

    op.drop_constraint("ck_tasks_status", "tasks", type_="check")
    op.create_check_constraint(
        "ck_tasks_status",
        "tasks",
        "status IN ('open', 'done', 'archived')",
    )
