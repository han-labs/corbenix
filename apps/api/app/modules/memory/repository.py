"""Memory data access: context items, FTS and vector candidate retrieval (own tables only)."""

from collections.abc import Sequence
from typing import Any
import uuid

from sqlalchemy import Integer, String, bindparam, select, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.llm_router import assert_embedding_dims
from app.modules.memory.models import ContextItem

_USER = bindparam("user_id", type_=PG_UUID(as_uuid=True))
_LIMIT = bindparam("limit", type_=Integer)

# `search_tsv` is built by trigger with corbenix_unaccent + 'simple'; the query side uses the
# same wrapper so diacritic variants match.
_FTS = text(
    """
    SELECT c.id, ts_rank_cd(c.search_tsv, q.query) AS rank
    FROM context_items c, to_tsquery('simple', corbenix_unaccent(:tsquery)) AS q(query)
    WHERE c.user_id = :user_id AND c.search_tsv @@ q.query
    ORDER BY rank DESC, c.id ASC
    LIMIT :limit
    """
).bindparams(bindparam("tsquery", type_=String), _USER, _LIMIT)

_VECTOR = text(
    """
    SELECT c.id, 1 - (c.embedding <=> CAST(:embedding AS vector)) AS similarity
    FROM context_items c
    WHERE c.user_id = :user_id AND c.embedding IS NOT NULL
    ORDER BY c.embedding <=> CAST(:embedding AS vector) ASC, c.id ASC
    LIMIT :limit
    """
).bindparams(bindparam("embedding", type_=String), _USER, _LIMIT)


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
        user_id=user_id, title=title, content=content, source_url=source_url,
        life_area=life_area, embedding=embedding, task_id=task_id, raw_inbox_id=raw_inbox_id,
    )
    session.add(item)
    await session.flush()
    return item


async def fts_candidates(
    session: AsyncSession, user_id: uuid.UUID, tsquery: str, limit: int
) -> Sequence[Any]:
    if not tsquery:
        return []
    return (await session.execute(
        _FTS, {"tsquery": tsquery, "user_id": user_id, "limit": limit}
    )).mappings().all()


async def vector_candidates(
    session: AsyncSession, user_id: uuid.UUID, embedding: list[float], limit: int
) -> Sequence[Any]:
    assert_embedding_dims(embedding)
    return (await session.execute(
        _VECTOR,
        {"embedding": vector_literal(embedding), "user_id": user_id, "limit": limit},
    )).mappings().all()


async def get_items(
    session: AsyncSession, user_id: uuid.UUID, ids: list[uuid.UUID]
) -> dict[uuid.UUID, ContextItem]:
    if not ids:
        return {}
    rows = (await session.execute(
        select(ContextItem).where(ContextItem.user_id == user_id, ContextItem.id.in_(ids))
    )).scalars()
    return {row.id: row for row in rows}
