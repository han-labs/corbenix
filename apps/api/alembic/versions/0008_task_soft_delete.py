"""Add nullable `deleted_at` column and user index on `tasks` for 7-day soft-delete Trash.

Revision ID: 0008_task_soft_delete
Revises: 0007_liod_memory_summaries
Create Date: 2026-12-07
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0008_task_soft_delete"
down_revision: str | Sequence[str] | None = "0007_liod_memory_summaries"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("tasks", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_tasks_user_deleted_at", "tasks", ["user_id", "deleted_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_tasks_user_deleted_at", table_name="tasks")
    op.drop_column("tasks", "deleted_at")
