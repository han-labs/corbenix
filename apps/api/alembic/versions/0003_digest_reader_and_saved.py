"""Create `digest_items` table for Daily Tech Digest reader & saved archive.

Revision ID: 0003_digest_reader_and_saved
Revises: 0002_trello_and_agent_config
Create Date: 2026-12-05
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0003_digest_reader_and_saved"
down_revision: str | Sequence[str] | None = "0002_trello_and_agent_config"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "digest_items",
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
        sa.Column("title", sa.String(length=500), nullable=False),
        sa.Column("source_name", sa.String(length=128), nullable=False),
        sa.Column("source_url", sa.String(length=2048), nullable=False),
        sa.Column(
            "category",
            sa.String(length=32),
            server_default=sa.text("'engineering'"),
            nullable=False,
        ),
        sa.Column("published_date", sa.Date(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column(
            "key_takeaways",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("reader_content", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("is_saved", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("is_read", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.CheckConstraint(
            "category IN ('ai_models', 'engineering', 'big_tech', 'tooling')",
            name="ck_digest_items_category",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "source_url", name="uq_digest_items_user_url"),
    )
    op.create_index("ix_digest_items_user_id", "digest_items", ["user_id"], unique=False)
    op.create_index(
        "ix_digest_items_user_date", "digest_items", ["user_id", "published_date"], unique=False
    )
    op.create_index(
        "ix_digest_items_user_saved", "digest_items", ["user_id", "is_saved"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_digest_items_user_saved", table_name="digest_items")
    op.drop_index("ix_digest_items_user_date", table_name="digest_items")
    op.drop_index("ix_digest_items_user_id", table_name="digest_items")
    op.drop_table("digest_items")
