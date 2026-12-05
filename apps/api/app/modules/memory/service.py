"""Memory service: Vietnamese hybrid search (unaccent FTS + pgvector cosine + RRF k=60)."""

from dataclasses import dataclass
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.llm_router import LLMRouter
from app.core.telemetry import TelemetryRecorder, TraceContext
from app.modules.memory import hybrid_search as hs
from app.modules.memory import repository
from app.modules.memory.models import ContextItem


@dataclass(frozen=True)
class ContextHit:
    """A retrieved context item with citation data and retrieval provenance."""

    item_id: uuid.UUID
    title: str
    content: str
    source_url: str | None
    life_area: str
    score: float
    matched_by: list[str]
    fts_rank: float | None
    vector_similarity: float | None


class MemoryService:
    def __init__(self, session: AsyncSession, router: LLMRouter, *,
                 user_id: uuid.UUID | None = None,
                 vector_floor: float | None = None):
        self._session = session
        self._router = router
        self._user_id = user_id or get_settings().corbenix_default_user_id
        self._vector_floor = (
            vector_floor if vector_floor is not None
            else float(getattr(router.embedder, "similarity_floor", hs.VECTOR_SIMILARITY_FLOOR))
        )

    async def add_context_item(
        self, *, title: str, content: str = "", source_url: str | None = None,
        life_area: str = "work", task_id: uuid.UUID | None = None,
        raw_inbox_id: uuid.UUID | None = None, recorder: TelemetryRecorder | None = None,
    ) -> ContextItem:
        """Store a context item with a 768-d embedding of `title + content`."""
        if not title.strip():
            raise ValueError("Context item title must not be empty.")
        [embedding] = await self._router.embed(
            [f"{title}\n{content}"], recorder=recorder,
            trace=TraceContext(graph_name="memory", node_name="embed_context_item"),
        )
        return await repository.create_context_item(
            self._session, title=title, content=content, source_url=source_url,
            life_area=life_area, embedding=embedding, user_id=self._user_id,
            task_id=task_id, raw_inbox_id=raw_inbox_id,
        )

    async def hybrid_search(
        self, query: str, top_k: int = 5, *, recorder: TelemetryRecorder | None = None,
    ) -> list[ContextHit]:
        """Fuse FTS and vector rankings with RRF (k=60).

        Relevance floor: a vector candidate counts only if cosine similarity >= floor; an FTS
        candidate must match at least one non-stopword query token. Items passing neither
        channel are never returned, so unrelated noise is dropped.
        """
        if top_k <= 0:
            raise ValueError("top_k must be positive.")
        if not query.strip():
            return []
        [query_vec] = await self._router.embed(
            [query], recorder=recorder,
            trace=TraceContext(graph_name="memory", node_name="embed_query"),
        )
        fts_rows = await repository.fts_candidates(
            self._session, self._user_id, hs.build_tsquery(query), hs.CANDIDATE_POOL
        )
        vec_rows = [
            r for r in await repository.vector_candidates(
                self._session, self._user_id, query_vec, hs.CANDIDATE_POOL
            )
            if float(r["similarity"]) >= self._vector_floor
        ]
        fts_rank = {r["id"]: float(r["rank"]) for r in fts_rows}
        vec_sim = {r["id"]: float(r["similarity"]) for r in vec_rows}
        scores = hs.rrf_fuse([[r["id"] for r in fts_rows], [r["id"] for r in vec_rows]])
        ordered = sorted(scores, key=lambda i: (-scores[i], str(i)))[:top_k]
        items = await repository.get_items(self._session, self._user_id, ordered)
        return [
            ContextHit(
                item_id=i, title=items[i].title, content=items[i].content,
                source_url=items[i].source_url, life_area=items[i].life_area,
                score=scores[i],
                matched_by=hs.FusedHit(i, scores[i], fts_rank.get(i), vec_sim.get(i)).matched_by,
                fts_rank=fts_rank.get(i), vector_similarity=vec_sim.get(i),
            )
            for i in ordered if i in items
        ]
