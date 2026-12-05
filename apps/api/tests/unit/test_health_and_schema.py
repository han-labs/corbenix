"""Health endpoint, DSN normalization, Alembic filter, and DB schema tests."""

import ast
from pathlib import Path
from unittest.mock import AsyncMock, patch
import uuid

from httpx import AsyncClient
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import agent_routers, core_routers
from app.core.db import DATABASE_URL, PSYCOPG_CONNECT_KWARGS, psycopg_dsn
from app.main import create_app
from app.modules.approvals.models import PendingApproval
from app.modules.memory.models import ContextItem
from app.modules.planning.models import Task

EXPECTED_TABLES = {
    "inbox_raw",
    "tasks",
    "context_items",
    "pending_approvals",
    "watcher_sessions",
    "agent_traces",
    "llm_usage_logs",
}


def test_psycopg_dsn_normalization_and_validation() -> None:
    """psycopg_dsn converts asyncpg/psycopg SQLAlchemy URLs and rejects invalid schemes."""
    assert DATABASE_URL.startswith("postgresql+asyncpg://")
    assert PSYCOPG_CONNECT_KWARGS == {"autocommit": True, "prepare_threshold": 0}

    assert psycopg_dsn("postgresql+asyncpg://u:p@host:5432/db") == "postgresql://u:p@host:5432/db"
    assert psycopg_dsn("postgresql+psycopg://u:p@host:5432/db") == "postgresql://u:p@host:5432/db"
    assert psycopg_dsn("postgres://u:p@host:5432/db") == "postgresql://u:p@host:5432/db"
    assert psycopg_dsn("postgresql://u:p@host:5432/db") == "postgresql://u:p@host:5432/db"

    with pytest.raises(ValueError):
        psycopg_dsn("")
    with pytest.raises(ValueError):
        psycopg_dsn("sqlite:///tmp/test.db")


def test_alembic_include_object_ignores_langgraph_checkpoints() -> None:
    """alembic/env.py include_object ignores LangGraph checkpoint* tables."""
    env_path = Path(__file__).resolve().parents[2] / "alembic" / "env.py"
    source = env_path.read_text(encoding="utf-8")
    tree = ast.parse(source, filename=str(env_path))

    selected_nodes = [
        node
        for node in tree.body
        if (
            isinstance(node, ast.Assign)
            and any(isinstance(t, ast.Name) and t.id == "LANGGRAPH_CHECKPOINT_TABLES" for t in node.targets)
        )
        or (isinstance(node, ast.FunctionDef) and node.name == "include_object")
    ]
    module_ast = ast.Module(body=selected_nodes, type_ignores=[])
    namespace: dict[str, object] = {}
    exec(compile(module_ast, str(env_path), "exec"), namespace)
    include_object = namespace["include_object"]

    for table_name in (
        "checkpoints",
        "checkpoint_blobs",
        "checkpoint_writes",
        "checkpoint_migrations",
        "checkpoint_custom_v2",
    ):
        assert include_object(None, table_name, "table", True, None) is False  # type: ignore[operator]

    for business_table in EXPECTED_TABLES:
        assert include_object(None, business_table, "table", True, None) is True  # type: ignore[operator]


async def test_health_endpoint_ok(client: AsyncClient) -> None:
    """GET /api/v1/health returns HTTP 200 with exact contract v1.0 payload."""
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "db": "ok",
        "pgvector": True,
        "version": "1.0",
    }


async def test_health_endpoint_degraded_when_db_unavailable(client: AsyncClient) -> None:
    """Negative boundary: health endpoint returns 503 degraded if DB check fails."""
    with patch("app.main.check_db_health", new=AsyncMock(return_value=(False, False))):
        response = await client.get("/api/v1/health")
    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "db": "error",
        "pgvector": False,
        "version": "1.0",
    }


async def test_schema_extensions_tables_indexes_and_unaccent(db_session: AsyncSession) -> None:
    """Verify Postgres extensions, 7 tables with user_id, 768-d HNSW, and IMMUTABLE unaccent."""
    ext_rows = (
        await db_session.execute(
            text("SELECT extname FROM pg_extension WHERE extname IN ('vector', 'unaccent')")
        )
    ).scalars().all()
    assert set(ext_rows) == {"vector", "unaccent"}

    provolatile = (
        await db_session.execute(
            text("SELECT provolatile::text FROM pg_proc WHERE proname = 'corbenix_unaccent'")
        )
    ).scalar_one()
    assert provolatile == "i"

    unaccented = (
        await db_session.execute(
            text("SELECT corbenix_unaccent('Tiếng Việt có dấu Đ đ')")
        )
    ).scalar_one()
    assert unaccented == "Tieng Viet co dau D d"

    tables = set(
        (
            await db_session.execute(
                text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
            )
        ).scalars().all()
    )
    assert EXPECTED_TABLES.issubset(tables)

    for table in EXPECTED_TABLES:
        has_user_id = (
            await db_session.execute(
                text(
                    "SELECT data_type FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND table_name = :t AND column_name = 'user_id'"
                ),
                {"t": table},
            )
        ).scalar_one_or_none()
        assert has_user_id == "uuid", f"{table} missing UUID user_id column"

    vector_dims = (
        await db_session.execute(
            text(
                "SELECT table_name, format_type(a.atttypid, a.atttypmod) "
                "FROM pg_attribute a "
                "JOIN pg_class c ON a.attrelid = c.oid "
                "JOIN information_schema.tables t ON t.table_name = c.relname "
                "WHERE t.table_schema = 'public' AND a.attname = 'embedding' "
                "AND c.relname IN ('tasks', 'context_items')"
            )
        )
    ).all()
    assert dict(vector_dims) == {
        "tasks": "vector(768)",
        "context_items": "vector(768)",
    }

    indexes = set(
        (
            await db_session.execute(
                text("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'")
            )
        ).scalars().all()
    )
    assert {
        "ix_tasks_embedding_hnsw",
        "ix_context_items_embedding_hnsw",
        "ix_tasks_search_tsv",
        "ix_context_items_search_tsv",
        "uq_pending_approvals_active_thread",
    }.issubset(indexes)


async def test_tasks_fts_trigger_populates_unaccented_tsvector(db_session: AsyncSession) -> None:
    """BEFORE INSERT OR UPDATE trigger populates search_tsv for Vietnamese diacritic-free matching."""
    task = Task(
        title="Báo cáo kiến trúc Corbenix tuần này",
        description="Kiểm tra hệ thống Đánh giá tiếng Việt",
        life_area="work",
    )
    db_session.add(task)
    await db_session.flush()

    matched = (
        await db_session.execute(
            text(
                "SELECT id FROM tasks WHERE id = :id "
                "AND search_tsv @@ to_tsquery('simple', 'bao & cao & tieng & viet')"
            ),
            {"id": task.id},
        )
    ).scalar_one_or_none()
    assert matched == task.id


async def test_pending_approvals_partial_unique_index_behavior(db_session: AsyncSession) -> None:
    """Partial unique index enforces <=1 pending/resolving per thread while allowing historical rows."""
    thread_id = f"thread-{uuid.uuid4()}"

    # Multiple resolved historical rows for the same thread_id are permitted (multi-interrupt thread).
    db_session.add_all(
        [
            PendingApproval(
                thread_id=thread_id,
                action_type="update_task",
                summary_text="Approved step 1",
                status="approved",
            ),
            PendingApproval(
                thread_id=thread_id,
                action_type="delete_task",
                summary_text="Rejected step 2",
                status="rejected",
            ),
            PendingApproval(
                thread_id=thread_id,
                action_type="reschedule_task",
                summary_text="Active pending step 3",
                status="pending",
            ),
        ]
    )
    await db_session.flush()

    # Second active pending row on the same thread_id must fail IntegrityError.
    db_session.add(
        PendingApproval(
            thread_id=thread_id,
            action_type="delete_task",
            summary_text="Duplicate active step",
            status="pending",
        )
    )
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()


async def test_context_items_fts_trigger_and_router_stubs(db_session: AsyncSession) -> None:
    """context_items FTS trigger handles Vietnamese diacritics and stub registrars wire cleanly."""
    item = ContextItem(
        title="Ghi chú Nghiên cứu PostgreSQL",
        content="Hướng dẫn pgvector HNSW và tìm kiếm tiếng Việt",
        source_url="https://example.com/corbenix-rag",
        life_area="study",
    )
    db_session.add(item)
    await db_session.flush()

    matched = (
        await db_session.execute(
            text(
                "SELECT id FROM context_items WHERE id = :id "
                "AND search_tsv @@ to_tsquery('simple', 'nghien & cuu & tieng & viet')"
            ),
            {"id": item.id},
        )
    ).scalar_one_or_none()
    assert matched == item.id

    with (
        patch.object(core_routers, "register", wraps=core_routers.register) as core_reg,
        patch.object(agent_routers, "register", wraps=agent_routers.register) as agent_reg,
    ):
        app_instance = create_app()
        assert app_instance.title == "Corbenix API"
        core_reg.assert_called_once_with(app_instance)
        agent_reg.assert_called_once_with(app_instance)

