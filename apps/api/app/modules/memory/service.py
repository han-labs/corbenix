"""Memory service: Vietnamese hybrid search, document ingestion/chunking, and cited RAG Q&A."""

from dataclasses import dataclass
import json
import logging
import re
import time
import uuid

from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.llm_router import (
    LLMRouter,
    LLMRouterError,
    ProviderError,
    StubProvider,
    normalize_text,
)
from app.core.telemetry import TelemetryRecorder, TraceContext
from app.core.token_budget import BudgetChunk, estimate_tokens, trim_context_chunks
from app.modules.memory import hybrid_search as hs
from app.modules.memory import repository
from app.modules.memory.doc_parser import (
    DEFAULT_CHUNK_OVERLAP_CHARS,
    DEFAULT_CHUNK_SIZE_CHARS,
    ParsedDocument,
    format_chunk_title,
    parse_and_chunk_document,
)
from app.modules.memory.models import ContextItem

logger = logging.getLogger(__name__)

_EMBED_BATCH_SIZE = 32
_NO_MATCH_ANSWER = "Chưa tìm thấy đoạn tài liệu phù hợp trong kho ngữ cảnh cho câu hỏi này."
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")


class _RagAnswerSchema(BaseModel):
    answer: str = Field(min_length=1, max_length=4000)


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


@dataclass(frozen=True)
class DocumentIngestResult:
    """Summary and persisted ContextItem rows for an ingested document."""

    parsed: ParsedDocument
    estimated_tokens: int
    items: list[ContextItem]


@dataclass(frozen=True)
class RagCitation:
    """Single citation selected after context-window token budget packing."""

    item_id: uuid.UUID
    title: str
    excerpt: str
    source_url: str | None
    score: float
    matched_by: list[str]


@dataclass(frozen=True)
class RagTokenBudgetStats:
    """Token budget consumption stats for an ask call."""

    used_tokens: int
    budget_tokens: int
    chunks_used: int
    chunks_dropped: int


@dataclass(frozen=True)
class ContextAskResult:
    """Grounded RAG answer plus citations, token budget, and provider telemetry."""

    question: str
    answer: str
    citations: list[RagCitation]
    token_budget: RagTokenBudgetStats
    provider: str
    model: str
    latency_ms: int


def _make_excerpt(content: str, max_chars: int = 260) -> str:
    compact = " ".join(content.split())
    if len(compact) <= max_chars:
        return compact
    cut = compact[: max_chars - 1].rfind(" ")
    prefix = compact[:cut] if cut > max_chars // 2 else compact[: max_chars - 1]
    return f"{prefix.rstrip()}…"


def _extractive_grounded_answer(
    question: str,
    selected: list[tuple[BudgetChunk, ContextHit]],
) -> str:
    """Deterministic offline synthesis grounded strictly in retrieved citation text."""
    q_tokens = set(re.findall(r"[a-z0-9]{2,}", normalize_text(question)))
    bullets: list[str] = []

    for idx, (chunk, _hit) in enumerate(selected[:3], start=1):
        sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(chunk.content) if s.strip()]
        best_sentence = sentences[0] if sentences else ""
        best_overlap = -1
        for sentence in sentences:
            s_tokens = set(re.findall(r"[a-z0-9]{2,}", normalize_text(sentence)))
            overlap = len(q_tokens & s_tokens)
            if overlap > best_overlap:
                best_overlap = overlap
                best_sentence = sentence
        excerpt = _make_excerpt(best_sentence or chunk.content, max_chars=240)
        bullets.append(f"- Theo **{chunk.title}** [{idx}]: {excerpt}")

    return "Tổng hợp trực tiếp từ tài liệu đã tìm thấy:\n" + "\n".join(bullets)


class MemoryService:
    def __init__(
        self,
        session: AsyncSession,
        router: LLMRouter,
        *,
        user_id: uuid.UUID | None = None,
        vector_floor: float | None = None,
    ):
        self._session = session
        self._router = router
        self._user_id = user_id or get_settings().corbenix_default_user_id
        self._vector_floor = (
            vector_floor
            if vector_floor is not None
            else float(getattr(router.embedder, "similarity_floor", hs.VECTOR_SIMILARITY_FLOOR))
        )

    async def add_context_item(
        self,
        *,
        title: str,
        content: str = "",
        source_url: str | None = None,
        life_area: str = "work",
        task_id: uuid.UUID | None = None,
        raw_inbox_id: uuid.UUID | None = None,
        recorder: TelemetryRecorder | None = None,
    ) -> ContextItem:
        """Store a context item with a 768-d embedding of `title + content`."""
        if not title.strip():
            raise ValueError("Context item title must not be empty.")
        [embedding] = await self._router.embed(
            [f"{title}\n{content}"],
            recorder=recorder,
            trace=TraceContext(graph_name="memory", node_name="embed_context_item"),
        )
        return await repository.create_context_item(
            self._session,
            title=title,
            content=content,
            source_url=source_url,
            life_area=life_area,
            embedding=embedding,
            user_id=self._user_id,
            task_id=task_id,
            raw_inbox_id=raw_inbox_id,
        )

    async def ingest_document(
        self,
        *,
        filename: str | None,
        raw_bytes: bytes,
        life_area: str = "study",
        task_id: uuid.UUID | None = None,
        chunk_size_chars: int = DEFAULT_CHUNK_SIZE_CHARS,
        overlap_chars: int = DEFAULT_CHUNK_OVERLAP_CHARS,
        recorder: TelemetryRecorder | None = None,
    ) -> DocumentIngestResult:
        """Parse PDF/MD/TXT bytes into overlapping chunks, embed in batches, and store."""
        parsed = parse_and_chunk_document(
            filename,
            raw_bytes,
            chunk_size_chars=chunk_size_chars,
            overlap_chars=overlap_chars,
        )
        titles = [
            format_chunk_title(parsed.filename, parsed.file_type, chunk)
            for chunk in parsed.chunks
        ]
        embed_inputs = [
            f"{title}\n{chunk.text}" for title, chunk in zip(titles, parsed.chunks, strict=True)
        ]

        embeddings: list[list[float]] = []
        trace = TraceContext(
            graph_name="memory",
            node_name="embed_document_chunks",
            metadata={"filename": parsed.filename, "file_type": parsed.file_type},
        )
        for offset in range(0, len(embed_inputs), _EMBED_BATCH_SIZE):
            batch_vecs = await self._router.embed(
                embed_inputs[offset : offset + _EMBED_BATCH_SIZE],
                recorder=recorder,
                trace=trace,
            )
            embeddings.extend(batch_vecs)

        rows = [
            {
                "user_id": self._user_id,
                "title": title,
                "content": chunk.text,
                "source_url": None,
                "life_area": life_area,
                "embedding": vec,
                "task_id": task_id,
                "raw_inbox_id": None,
            }
            for title, chunk, vec in zip(titles, parsed.chunks, embeddings, strict=True)
        ]
        items = await repository.create_context_items_batch(self._session, rows)
        estimated_tokens = sum(estimate_tokens(text) for text in embed_inputs)

        logger.info(
            "Ingested document '%s' (%s): %s pages, %s chunks, ~%s tokens",
            parsed.filename,
            parsed.file_type,
            parsed.page_count,
            len(items),
            estimated_tokens,
            extra={"trace_id": trace.trace_id},
        )
        return DocumentIngestResult(
            parsed=parsed,
            estimated_tokens=estimated_tokens,
            items=items,
        )

    async def hybrid_search(
        self,
        query: str,
        top_k: int = 5,
        *,
        task_id: uuid.UUID | None = None,
        life_area: str | None = None,
        recorder: TelemetryRecorder | None = None,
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
            [query],
            recorder=recorder,
            trace=TraceContext(graph_name="memory", node_name="embed_query"),
        )
        fts_rows = await repository.fts_candidates(
            self._session,
            self._user_id,
            hs.build_tsquery(query),
            hs.CANDIDATE_POOL,
            task_id=task_id,
            life_area=life_area,
        )
        vec_rows = [
            r
            for r in await repository.vector_candidates(
                self._session,
                self._user_id,
                query_vec,
                hs.CANDIDATE_POOL,
                task_id=task_id,
                life_area=life_area,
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
                item_id=i,
                title=items[i].title,
                content=items[i].content,
                source_url=items[i].source_url,
                life_area=items[i].life_area,
                score=scores[i],
                matched_by=hs.FusedHit(i, scores[i], fts_rank.get(i), vec_sim.get(i)).matched_by,
                fts_rank=fts_rank.get(i),
                vector_similarity=vec_sim.get(i),
            )
            for i in ordered
            if i in items
        ]

    async def ask_documents(
        self,
        *,
        question: str,
        task_id: uuid.UUID | None = None,
        life_area: str | None = None,
        top_k: int = 5,
        max_context_tokens: int = 1600,
        recorder: TelemetryRecorder | None = None,
    ) -> ContextAskResult:
        """Retrieve hybrid context chunks, apply token budget, and return cited answer."""
        started = time.perf_counter()
        trace = TraceContext(graph_name="memory", node_name="rag_ask")
        hits = await self.hybrid_search(
            question,
            top_k=top_k,
            task_id=task_id,
            life_area=life_area,
            recorder=recorder,
        )

        if not hits:
            latency_ms = int((time.perf_counter() - started) * 1000)
            return ContextAskResult(
                question=question,
                answer=_NO_MATCH_ANSWER,
                citations=[],
                token_budget=RagTokenBudgetStats(
                    used_tokens=0,
                    budget_tokens=max_context_tokens,
                    chunks_used=0,
                    chunks_dropped=0,
                ),
                provider=self._router.llm.name,
                model=self._router.llm.model,
                latency_ms=latency_ms,
            )

        hit_by_id = {str(h.item_id): h for h in hits}
        budget_inputs = [
            BudgetChunk(
                item_id=str(h.item_id),
                title=h.title,
                content=h.content,
                score=h.score,
            )
            for h in hits
        ]
        trimmed = trim_context_chunks(budget_inputs, max_tokens=max_context_tokens)
        paired: list[tuple[BudgetChunk, ContextHit]] = [
            (chunk, hit_by_id[chunk.item_id])
            for chunk in trimmed.selected_chunks
            if chunk.item_id in hit_by_id
        ]

        citations = [
            RagCitation(
                item_id=hit.item_id,
                title=hit.title,
                excerpt=_make_excerpt(chunk.content),
                source_url=hit.source_url,
                score=hit.score,
                matched_by=hit.matched_by,
            )
            for chunk, hit in paired
        ]

        answer, used_provider, used_model = await self._synthesize_answer(
            question=question,
            paired=paired,
            trace=trace,
            recorder=recorder,
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
        logger.info(
            "Answered RAG query using %s/%s (%s chunks, %s/%s tokens)",
            used_provider,
            used_model,
            len(citations),
            trimmed.total_tokens,
            trimmed.budget_tokens,
            extra={"trace_id": trace.trace_id},
        )
        return ContextAskResult(
            question=question,
            answer=answer,
            citations=citations,
            token_budget=RagTokenBudgetStats(
                used_tokens=trimmed.total_tokens,
                budget_tokens=trimmed.budget_tokens,
                chunks_used=len(citations),
                chunks_dropped=trimmed.dropped_count,
            ),
            provider=used_provider,
            model=used_model,
            latency_ms=latency_ms,
        )

    async def _synthesize_answer(
        self,
        *,
        question: str,
        paired: list[tuple[BudgetChunk, ContextHit]],
        trace: TraceContext,
        recorder: TelemetryRecorder | None,
    ) -> tuple[str, str, str]:
        context_chunks_text = "\n\n---\n\n".join(
            f"[{idx}] {chunk.title}\n{chunk.content}"
            for idx, (chunk, _hit) in enumerate(paired, start=1)
        )
        if isinstance(self._router.llm, StubProvider):
            extractive = _extractive_grounded_answer(question, paired)
            self._router.llm.register_rule(
                "document_rag_ask",
                lambda _vars, ans=extractive: json.dumps({"answer": ans}, ensure_ascii=False),
            )

        target_recorder = recorder or self._router.recorder
        try:
            out = await self._router.complete_structured(
                "document_rag_ask",
                {"context_chunks": context_chunks_text, "question": question},
                _RagAnswerSchema,
                trace=trace,
                recorder=target_recorder,
            )
            used_provider = self._router.llm.name
            used_model = self._router.llm.model
            if target_recorder is not None and hasattr(target_recorder, "recent_traces"):
                spans = await target_recorder.recent_traces(limit=5, trace_id=trace.trace_id)
                ok_span = next((s for s in spans if s.status == "ok"), None)
                if ok_span is not None:
                    meta = ok_span.trace_metadata or {}
                    used_provider = str(meta.get("provider") or used_provider)
                    used_model = str(meta.get("model") or used_model)
            return out.answer.strip(), used_provider, used_model
        except (LLMRouterError, ProviderError) as exc:
            logger.warning(
                "RAG ask provider %s/%s failed (%s); using grounded extractive fallback",
                self._router.llm.name,
                self._router.llm.model,
                exc,
                extra={"trace_id": trace.trace_id},
            )
            fallback_answer = _extractive_grounded_answer(question, paired)
            return fallback_answer, "stub", "stub-extractive-fallback"
