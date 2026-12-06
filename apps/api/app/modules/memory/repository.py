"""Memory data access: context items, FTS and vector candidate retrieval (own tables only)."""

from collections.abc import Sequence
from typing import Any
import uuid

from sqlalchemy import Integer, String, bindparam, select, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.llm_router import assert_embedding_dims
from app.modules.memory.models import ContextItem


def vector_literal(embedding: list[float]) -> str:
    return "[" + ",".join(repr(float(v)) for v in embedding) + "]"


async def create_context_item(
    session: AsyncSession,
    *,
    title: str,
    content: str = "",
    source_url: str | None = None,
    life_area: str = "work",
    embedding: list[float] | None = None,
    user_id: uuid.UUID,
    task_id: uuid.UUID | None = None,
    raw_inbox_id: uuid.UUID | None = None,
) -> ContextItem:
    if embedding is not None:
        assert_embedding_dims(embedding)
    item = ContextItem(
        user_id=user_id,
        title=title,
        content=content,
        source_url=source_url,
        life_area=life_area,
        embedding=embedding,
        task_id=task_id,
        raw_inbox_id=raw_inbox_id,
    )
    session.add(item)
    await session.flush()
    return item


async def create_context_items_batch(
    session: AsyncSession,
    rows: Sequence[dict[str, Any]],
) -> list[ContextItem]:
    """Persist multiple embedded ContextItem rows efficiently in one database flush."""
    items: list[ContextItem] = []
    for row in rows:
        emb = row.get("embedding")
        if emb is not None:
            assert_embedding_dims(emb)
        items.append(
            ContextItem(
                user_id=row["user_id"],
                title=row["title"],
                content=row.get("content", ""),
                source_url=row.get("source_url"),
                life_area=row.get("life_area", "work"),
                embedding=emb,
                task_id=row.get("task_id"),
                raw_inbox_id=row.get("raw_inbox_id"),
            )
        )
    if not items:
        return []
    session.add_all(items)
    await session.flush()
    return items


def _build_filter_sql(
    task_id: uuid.UUID | None,
    life_area: str | None,
) -> tuple[str, list[Any], dict[str, Any]]:
    """Build static allowlisted SQL filter clauses and typed bindparams safely."""
    clauses = ["c.user_id = :user_id"]
    binds: list[Any] = [bindparam("user_id", type_=PG_UUID(as_uuid=True))]
    params: dict[str, Any] = {}
    if task_id is not None:
        clauses.append("c.task_id = :task_id")
        binds.append(bindparam("task_id", type_=PG_UUID(as_uuid=True)))
        params["task_id"] = task_id
    if life_area is not None:
        clauses.append("c.life_area = :life_area")
        binds.append(bindparam("life_area", type_=String))
        params["life_area"] = life_area
    return " AND ".join(clauses), binds, params


# `search_tsv` is built by trigger with corbenix_unaccent + 'simple'; the query side uses the
# same wrapper so diacritic variants match.
async def fts_candidates(
    session: AsyncSession,
    user_id: uuid.UUID,
    tsquery: str,
    limit: int,
    *,
    task_id: uuid.UUID | None = None,
    life_area: str | None = None,
) -> Sequence[Any]:
    if not tsquery:
        return []
    where_sql, filter_binds, filter_params = _build_filter_sql(task_id, life_area)
    stmt = text(
        f"""
        SELECT c.id, ts_rank_cd(c.search_tsv, q.query) AS rank
        FROM context_items c, to_tsquery('simple', corbenix_unaccent(:tsquery)) AS q(query)
        WHERE {where_sql} AND c.search_tsv @@ q.query
        ORDER BY rank DESC, c.id ASC
        LIMIT :limit
        """
    ).bindparams(
        bindparam("tsquery", type_=String),
        bindparam("limit", type_=Integer),
        *filter_binds,
    )
    return (
        await session.execute(
            stmt,
            {"tsquery": tsquery, "user_id": user_id, "limit": limit, **filter_params},
        )
    ).mappings().all()


async def vector_candidates(
    session: AsyncSession,
    user_id: uuid.UUID,
    embedding: list[float],
    limit: int,
    *,
    task_id: uuid.UUID | None = None,
    life_area: str | None = None,
) -> Sequence[Any]:
    assert_embedding_dims(embedding)
    where_sql, filter_binds, filter_params = _build_filter_sql(task_id, life_area)
    stmt = text(
        f"""
        SELECT c.id, 1 - (c.embedding <=> CAST(:embedding AS vector)) AS similarity
        FROM context_items c
        WHERE {where_sql} AND c.embedding IS NOT NULL
        ORDER BY c.embedding <=> CAST(:embedding AS vector) ASC, c.id ASC
        LIMIT :limit
        """
    ).bindparams(
        bindparam("embedding", type_=String),
        bindparam("limit", type_=Integer),
        *filter_binds,
    )
    return (
        await session.execute(
            stmt,
            {
                "embedding": vector_literal(embedding),
                "user_id": user_id,
                "limit": limit,
                **filter_params,
            },
        )
    ).mappings().all()


async def get_items(
    session: AsyncSession, user_id: uuid.UUID, ids: list[uuid.UUID]
) -> dict[uuid.UUID, ContextItem]:
    if not ids:
        return {}
    rows = (
        await session.execute(
            select(ContextItem).where(ContextItem.user_id == user_id, ContextItem.id.in_(ids))
        )
    ).scalars()
    return {row.id: row for row in rows}
