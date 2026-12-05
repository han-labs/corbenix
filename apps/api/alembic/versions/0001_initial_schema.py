"""Initial Corbenix Phase 1 schema with pgvector, unaccent wrapper, and FTS triggers.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-05
"""

from collections.abc import Sequence

from alembic import op
from pgvector.sqlalchemy import Vector
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. PostgreSQL extensions
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent")

    # 2. IMMUTABLE wrapper over STABLE public.unaccent() for deterministic Vietnamese FTS
    op.execute(
        """
        CREATE OR REPLACE FUNCTION corbenix_unaccent(input_text TEXT)
        RETURNS TEXT
        LANGUAGE sql
        IMMUTABLE
        PARALLEL SAFE
        AS $$
            SELECT public.unaccent('public.unaccent', COALESCE(input_text, ''));
        $$;
        """
    )

    # 3. inbox_raw
    op.create_table(
        "inbox_raw",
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
        sa.Column("source_channel", sa.String(length=32), nullable=False),
        sa.Column("external_message_id", sa.String(length=128), nullable=True),
        sa.Column("raw_text", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("transcript_text", sa.Text(), nullable=True),
        sa.Column("media_path", sa.String(length=512), nullable=True),
        sa.Column("media_kind", sa.String(length=16), server_default=sa.text("'none'"), nullable=False),
        sa.Column("media_purged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "processing_status",
            sa.String(length=32),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "source_channel IN ('telegram_text', 'telegram_voice', 'telegram_image', 'telegram_forward', 'web')",
            name="ck_inbox_raw_source_channel",
        ),
        sa.CheckConstraint(
            "media_kind IN ('none', 'audio', 'image')",
            name="ck_inbox_raw_media_kind",
        ),
        sa.CheckConstraint(
            "processing_status IN ('pending', 'processed', 'fallback_raw', 'failed')",
            name="ck_inbox_raw_processing_status",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("external_message_id", name="uq_inbox_raw_external_message_id"),
    )
    op.create_index("ix_inbox_raw_user_id", "inbox_raw", ["user_id"], unique=False)

    # 4. tasks
    op.create_table(
        "tasks",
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
        sa.Column("raw_inbox_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("title", sa.String(length=500), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("life_area", sa.String(length=32), server_default=sa.text("'work'"), nullable=False),
        sa.Column("status", sa.String(length=32), server_default=sa.text("'open'"), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_important", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("tier1_pinned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("inbox_unreviewed", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("first_step", sa.Text(), nullable=True),
        sa.Column(
            "last_touched_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("search_tsv", postgresql.TSVECTOR(), nullable=True),
        sa.Column("embedding", Vector(768), nullable=True),
        sa.CheckConstraint(
            "life_area IN ('work', 'study', 'personal_project', 'life')",
            name="ck_tasks_life_area",
        ),
        sa.CheckConstraint(
            "status IN ('open', 'done', 'archived')",
            name="ck_tasks_status",
        ),
        sa.ForeignKeyConstraint(["raw_inbox_id"], ["inbox_raw.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_tasks_user_id", "tasks", ["user_id"], unique=False)
    op.create_index("ix_tasks_raw_inbox_id", "tasks", ["raw_inbox_id"], unique=False)
    op.create_index("ix_tasks_due_at", "tasks", ["due_at"], unique=False)
    op.create_index("ix_tasks_status_life_area", "tasks", ["status", "life_area"], unique=False)
    op.create_index("ix_tasks_search_tsv", "tasks", ["search_tsv"], unique=False, postgresql_using="gin")
    op.create_index(
        "ix_tasks_embedding_hnsw",
        "tasks",
        ["embedding"],
        unique=False,
        postgresql_using="hnsw",
        postgresql_with={"m": 16, "ef_construction": 64},
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )

    # 5. context_items
    op.create_table(
        "context_items",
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
        sa.Column("raw_inbox_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("task_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("title", sa.String(length=500), nullable=False),
        sa.Column("content", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("source_url", sa.String(length=2048), nullable=True),
        sa.Column("life_area", sa.String(length=32), server_default=sa.text("'work'"), nullable=False),
        sa.Column("search_tsv", postgresql.TSVECTOR(), nullable=True),
        sa.Column("embedding", Vector(768), nullable=True),
        sa.CheckConstraint(
            "life_area IN ('work', 'study', 'personal_project', 'life')",
            name="ck_context_items_life_area",
        ),
        sa.ForeignKeyConstraint(["raw_inbox_id"], ["inbox_raw.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["task_id"], ["tasks.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_context_items_user_id", "context_items", ["user_id"], unique=False)
    op.create_index("ix_context_items_raw_inbox_id", "context_items", ["raw_inbox_id"], unique=False)
    op.create_index("ix_context_items_task_id", "context_items", ["task_id"], unique=False)
    op.create_index(
        "ix_context_items_search_tsv",
        "context_items",
        ["search_tsv"],
        unique=False,
        postgresql_using="gin",
    )
    op.create_index(
        "ix_context_items_embedding_hnsw",
        "context_items",
        ["embedding"],
        unique=False,
        postgresql_using="hnsw",
        postgresql_with={"m": 16, "ef_construction": 64},
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )

    # 6. pending_approvals
    op.create_table(
        "pending_approvals",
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
        sa.Column("action_type", sa.String(length=32), nullable=False),
        sa.Column("target_task_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "proposed_payload",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("summary_text", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), server_default=sa.text("'pending'"), nullable=False),
        sa.Column(
            "expires_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now() + interval '24 hours'"),
            nullable=False,
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_via", sa.String(length=32), nullable=True),
        sa.CheckConstraint(
            "action_type IN ('update_task', 'delete_task', 'reschedule_task')",
            name="ck_pending_approvals_action_type",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'resolving', 'approved', 'rejected', 'expired')",
            name="ck_pending_approvals_status",
        ),
        sa.CheckConstraint(
            "resolved_via IS NULL OR resolved_via IN ('telegram', 'web')",
            name="ck_pending_approvals_resolved_via",
        ),
        sa.ForeignKeyConstraint(["target_task_id"], ["tasks.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_pending_approvals_user_id", "pending_approvals", ["user_id"], unique=False)
    op.create_index(
        "ix_pending_approvals_target_task_id",
        "pending_approvals",
        ["target_task_id"],
        unique=False,
    )
    op.create_index("ix_pending_approvals_thread_id", "pending_approvals", ["thread_id"], unique=False)
    op.create_index(
        "ix_pending_approvals_status_expires_at",
        "pending_approvals",
        ["status", "expires_at"],
        unique=False,
    )
    op.create_index(
        "uq_pending_approvals_active_thread",
        "pending_approvals",
        ["thread_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('pending', 'resolving')"),
    )

    # 7. watcher_sessions
    op.create_table(
        "watcher_sessions",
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
        sa.Column("tool_name", sa.String(length=64), nullable=False),
        sa.Column("session_key", sa.String(length=128), nullable=False),
        sa.Column("project_name", sa.String(length=255), nullable=True),
        sa.Column("status", sa.String(length=32), server_default=sa.text("'running'"), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column(
            "last_heartbeat_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("last_notified_status", sa.String(length=32), nullable=True),
        sa.Column("last_notified_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('running', 'waiting_approval', 'done', 'error', 'stalled')",
            name="ck_watcher_sessions_status",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "session_key", name="uq_watcher_sessions_user_session_key"),
    )
    op.create_index("ix_watcher_sessions_user_id", "watcher_sessions", ["user_id"], unique=False)

    # 8. agent_traces
    op.create_table(
        "agent_traces",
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
        sa.Column("trace_id", sa.String(length=64), nullable=False),
        sa.Column("span_id", sa.String(length=64), nullable=False),
        sa.Column("parent_span_id", sa.String(length=64), nullable=True),
        sa.Column("graph_name", sa.String(length=128), nullable=False),
        sa.Column("node_name", sa.String(length=128), nullable=False),
        sa.Column("prompt_name", sa.String(length=128), nullable=True),
        sa.Column("prompt_version", sa.String(length=64), nullable=True),
        sa.Column("prompt_hash", sa.String(length=64), nullable=True),
        sa.Column("status", sa.String(length=32), server_default=sa.text("'ok'"), nullable=False),
        sa.Column("latency_ms", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "metadata",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_agent_traces_user_id", "agent_traces", ["user_id"], unique=False)
    op.create_index("ix_agent_traces_trace_id", "agent_traces", ["trace_id"], unique=False)
    op.create_index("ix_agent_traces_span_id", "agent_traces", ["span_id"], unique=False)
    op.create_index("ix_agent_traces_created_at", "agent_traces", ["created_at"], unique=False)

    # 9. llm_usage_logs
    op.create_table(
        "llm_usage_logs",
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
        sa.Column("trace_id", sa.String(length=64), nullable=False),
        sa.Column("provider", sa.String(length=64), nullable=False),
        sa.Column("model", sa.String(length=128), nullable=False),
        sa.Column("tokens_in", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("tokens_out", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "estimated_cost_usd",
            sa.Numeric(precision=10, scale=6),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_llm_usage_logs_user_id", "llm_usage_logs", ["user_id"], unique=False)
    op.create_index("ix_llm_usage_logs_trace_id", "llm_usage_logs", ["trace_id"], unique=False)
    op.create_index("ix_llm_usage_logs_created_at", "llm_usage_logs", ["created_at"], unique=False)

    # 10. BEFORE INSERT OR UPDATE triggers for Vietnamese FTS search_tsv
    op.execute(
        """
        CREATE OR REPLACE FUNCTION corbenix_tasks_search_tsv_trigger()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            NEW.search_tsv :=
                setweight(to_tsvector('simple', corbenix_unaccent(NEW.title)), 'A') ||
                setweight(to_tsvector('simple', corbenix_unaccent(COALESCE(NEW.description, ''))), 'B') ||
                setweight(to_tsvector('simple', corbenix_unaccent(COALESCE(NEW.first_step, ''))), 'C');
            RETURN NEW;
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_tasks_search_tsv
        BEFORE INSERT OR UPDATE OF title, description, first_step
        ON tasks
        FOR EACH ROW
        EXECUTE FUNCTION corbenix_tasks_search_tsv_trigger();
        """
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION corbenix_context_items_search_tsv_trigger()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            NEW.search_tsv :=
                setweight(to_tsvector('simple', corbenix_unaccent(NEW.title)), 'A') ||
                setweight(to_tsvector('simple', corbenix_unaccent(COALESCE(NEW.content, ''))), 'B') ||
                setweight(to_tsvector('simple', corbenix_unaccent(COALESCE(NEW.source_url, ''))), 'C');
            RETURN NEW;
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_context_items_search_tsv
        BEFORE INSERT OR UPDATE OF title, content, source_url
        ON context_items
        FOR EACH ROW
        EXECUTE FUNCTION corbenix_context_items_search_tsv_trigger();
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_context_items_search_tsv ON context_items")
    op.execute("DROP FUNCTION IF EXISTS corbenix_context_items_search_tsv_trigger()")
    op.execute("DROP TRIGGER IF EXISTS trg_tasks_search_tsv ON tasks")
    op.execute("DROP FUNCTION IF EXISTS corbenix_tasks_search_tsv_trigger()")

    op.drop_table("llm_usage_logs")
    op.drop_table("agent_traces")
    op.drop_table("watcher_sessions")
    op.drop_table("pending_approvals")
    op.drop_table("context_items")
    op.drop_table("tasks")
    op.drop_table("inbox_raw")

    op.execute("DROP FUNCTION IF EXISTS corbenix_unaccent(TEXT)")
