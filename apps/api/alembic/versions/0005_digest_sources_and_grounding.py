"""Add `digest_sources` whitelist table and vector/grounding columns on `digest_items`.

Revision ID: 0005_digest_sources_grounding
Revises: 0004_agent_integ_digest_3d
Create Date: 2026-12-06
"""

from collections.abc import Sequence

from alembic import op
from pgvector.sqlalchemy import Vector
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0005_digest_sources_grounding"
down_revision: str | Sequence[str] | None = "0004_agent_integ_digest_3d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "digest_sources",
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
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("feed_url", sa.String(length=2048), nullable=False),
        sa.Column(
            "source_type",
            sa.String(length=32),
            server_default=sa.text("'rss'"),
            nullable=False,
        ),
        sa.Column(
            "enabled",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column("last_fetched_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "source_type IN ('rss', 'blog', 'changelog')",
            name="ck_digest_sources_type",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "feed_url", name="uq_digest_sources_user_url"),
    )
    op.create_index("ix_digest_sources_user_id", "digest_sources", ["user_id"], unique=False)
    op.create_index(
        "ix_digest_sources_user_enabled",
        "digest_sources",
        ["user_id", "enabled"],
        unique=False,
    )

    op.add_column(
        "digest_items",
        sa.Column("embedding", Vector(768), nullable=True),
    )
    op.add_column(
        "digest_items",
        sa.Column(
            "citation_grounded",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_digest_items_embedding_hnsw",
        "digest_items",
        ["embedding"],
        unique=False,
        postgresql_using="hnsw",
        postgresql_with={"m": 16, "ef_construction": 64},
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )


def downgrade() -> None:
    op.drop_index("ix_digest_items_embedding_hnsw", table_name="digest_items")
    op.drop_column("digest_items", "citation_grounded")
    op.drop_column("digest_items", "embedding")
    op.drop_index("ix_digest_sources_user_enabled", table_name="digest_sources")
    op.drop_index("ix_digest_sources_user_id", table_name="digest_sources")
    op.drop_table("digest_sources")
