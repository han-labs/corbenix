"""Liod 3-Tier Memory Engine: Working Window + Rolling Summary + Long-Term User Memory."""

from __future__ import annotations

import logging
import math
import re
from typing import Any
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.llm_router import (
    LLMOutputError,
    LLMRouter,
    LLMRouterError,
    ProviderConfigError,
    ProviderError,
    StubProvider,
    normalize_text,
)
from app.core.telemetry import TelemetryRecorder, TraceContext, new_trace_id
from app.core.token_budget import BudgetChunk, trim_context_chunks
from app.modules.agent_chat import repository
from app.modules.agent_chat.guardrails import detect_prompt_injection, redact_sensitive_output
from app.modules.agent_chat.models import UserMemory
from app.modules.agent_chat.schemas import (
    LiodMemoryExtractOutput,
    normalize_memory_key,
)

logger = logging.getLogger(__name__)

WORKING_WINDOW_SIZE = 10
ROLLING_SUMMARY_TRIGGER_TOTAL = 12
ROLLING_SUMMARY_BATCH_THRESHOLD = 6
MAX_SUMMARY_CHARS = 1600
LONG_TERM_MEMORY_TOKEN_BUDGET = 700


def _cosine_similarity(a: list[float] | Any, b: list[float] | Any) -> float:
    if a is None or b is None or len(a) != len(b):
        return 0.0
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for x, y in zip(a, b, strict=True):
        fx = float(x)
        fy = float(y)
        dot += fx * fy
        norm_a += fx * fx
        norm_b += fy * fy
    if norm_a <= 0.0 or norm_b <= 0.0:
        return 0.0
    return max(0.0, dot / (math.sqrt(norm_a) * math.sqrt(norm_b)))


def _condense_messages_deterministically(
    prev_summary: str,
    older_messages: list[Any],
) -> str:
    """Condense older unsummarized turns cleanly into bullet highlights inside MAX_SUMMARY_CHARS."""
    lines: list[str] = [ln.strip() for ln in (prev_summary or "").splitlines() if ln.strip()]
    for msg in older_messages:
        snippet = " ".join((msg.content or "").split())
        if not snippet:
            continue
        if len(snippet) > 140:
            snippet = snippet[:137] + "..."
        prefix = "User" if msg.role == "user" else "Liod"
        bullet = f"- {prefix}: {redact_sensitive_output(snippet)}"
        if bullet not in lines:
            lines.append(bullet)

    # Retain earliest key context + most recent condensed bullets within budget
    joined = "\n".join(lines)
    if len(joined) <= MAX_SUMMARY_CHARS:
        return joined
    kept: list[str] = []
    used = 0
    for item in reversed(lines):
        if used + len(item) + 1 > MAX_SUMMARY_CHARS and kept:
            break
        kept.append(item)
        used += len(item) + 1
    kept.reverse()
    return "\n".join(kept)


async def refresh_rolling_summary_if_needed(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    thread_id: str,
) -> str:
    """Compress older unsummarized turns into `agent_chat_summaries` once thread passes threshold."""
    summary_row = await repository.get_summary(
        session, user_id=user_id, thread_id=thread_id
    )
    prev_summary = summary_row.summary_text if summary_row is not None else ""
    summarized_count = int(summary_row.summarized_message_count) if summary_row is not None else 0

    total = await repository.count_messages(
        session, user_id=user_id, thread_id=thread_id
    )
    if total <= ROLLING_SUMMARY_TRIGGER_TOTAL:
        return prev_summary

    target_summarized = total - WORKING_WINDOW_SIZE
    unsummarized = target_summarized - summarized_count
    if unsummarized < ROLLING_SUMMARY_BATCH_THRESHOLD:
        return prev_summary

    older_batch = await repository.list_messages_slice(
        session,
        user_id=user_id,
        thread_id=thread_id,
        offset=summarized_count,
        limit=unsummarized,
    )
    if not older_batch:
        return prev_summary

    new_summary = _condense_messages_deterministically(prev_summary, older_batch)
    await repository.upsert_summary(
        session,
        user_id=user_id,
        thread_id=thread_id,
        summary_text=new_summary,
        summarized_message_count=target_summarized,
    )
    return new_summary


async def retrieve_long_term_memories(
    session: AsyncSession,
    router: LLMRouter,
    *,
    user_id: uuid.UUID,
    query: str,
    top_k: int = 6,
) -> list[UserMemory]:
    """Retrieve top durable user memories combining vector cosine similarity and key/lexical match."""
    rows = await repository.list_user_memories(session, user_id=user_id, limit=80)
    if not rows:
        return []

    query_vec: list[float] | None = None
    if query.strip():
        try:
            [query_vec] = await router.embed(
                [query],
                trace=TraceContext(
                    trace_id=new_trace_id(),
                    graph_name="liod_agent",
                    node_name="embed_memory_query",
                ),
            )
        except Exception:
            logger.debug("Long-term memory query embedding skipped gracefully.", exc_info=True)

    q_tokens = {tok for tok in re.findall(r"[a-z0-9]{2,}", normalize_text(query))}
    scored: list[tuple[float, int, UserMemory]] = []
    total_rows = len(rows)
    for idx, row in enumerate(rows):
        vec_score = _cosine_similarity(query_vec, row.embedding)
        row_tokens = {
            tok
            for tok in re.findall(
                r"[a-z0-9]{2,}",
                f"{normalize_text(row.memory_key)} {normalize_text(row.content)}",
            )
        }
        overlap = len(q_tokens & row_tokens) / max(1, len(q_tokens)) if q_tokens else 0.0
        recency_boost = (total_rows - idx) / max(1, total_rows) * 0.15
        combined = vec_score * 0.65 + overlap * 0.45 + recency_boost + float(row.confidence) * 0.05
        scored.append((combined, -idx, row))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [row for _, _, row in scored[: max(1, top_k)]]


def format_long_term_memories_for_prompt(memories: list[UserMemory]) -> str:
    """Pack retrieved `user_memories` cleanly inside `LONG_TERM_MEMORY_TOKEN_BUDGET`."""
    if not memories:
        return "(chưa có trí nhớ dài hạn nào được lưu)"
    chunks = [
        BudgetChunk(
            item_id=str(m.id),
            title=f"[{m.category}] {m.memory_key}",
            content=redact_sensitive_output(m.content),
            score=float(m.confidence),
        )
        for m in memories
    ]
    trimmed = trim_context_chunks(chunks, max_tokens=LONG_TERM_MEMORY_TOKEN_BUDGET)
    return "\n".join(f"- {c.title}: {c.content}" for c in trimmed.selected_chunks)


def extract_rule_memories(user_message: str) -> list[dict[str, Any]]:
    """Deterministic Vietnamese/English durable memory extractor (projects, preferences, habits, rules)."""
    cleaned = redact_sensitive_output((user_message or "").strip())
    if not cleaned:
        return []
    blocked, _ = detect_prompt_injection(cleaned)
    if blocked:
        return []

    folded = normalize_text(cleaned)
    found: dict[str, dict[str, Any]] = {}

    # 1. Explicit named academic/engineering projects
    for slug, label in (
        ("nckh", "NCKH"),
        ("pose", "POSE"),
        ("corbenix", "Corbenix"),
    ):
        if re.search(rf"\b{slug}\b", folded):
            # Capture project mention if user frames work/research context or explicit remember
            if any(
                k in folded
                for k in (
                    "dang lam",
                    "do an",
                    "du an",
                    "tieu luan",
                    "nghien cuu",
                    "thao luan",
                    "so lieu",
                    "uu tien",
                    "nho ",
                    "ghi nho",
                )
            ):
                key = f"project:{slug}"
                snippet = next(
                    (
                        ln.strip()
                        for ln in cleaned.splitlines()
                        if re.search(rf"\b{slug}\b", normalize_text(ln))
                    ),
                    cleaned[:180],
                )
                found[key] = {
                    "category": "project",
                    "memory_key": key,
                    "content": f"Dự án {label}: {snippet[:260]}",
                    "confidence": 0.92,
                }

    # General ongoing project phrase: "tôi đang làm dự án/đồ án X"
    m_proj = re.search(
        r"(?:toi|minh)\s+dang\s+(?:lam|theo|phat trien)\s+(?:du an|do an|mon)\s+([^\n.,;!?]{3,60})",
        folded,
    )
    if m_proj:
        raw_name = m_proj.group(1).strip()
        slug = normalize_memory_key(raw_name.replace(" ", "_"))[:40]
        key = f"project:{slug}"
        if key not in found and not any(tok in key for tok in ("nckh", "pose", "corbenix")):
            found[key] = {
                "category": "project",
                "memory_key": key,
                "content": cleaned[:260],
                "confidence": 0.9,
            }

    # 2. User preferences
    if any(
        k in folded
        for k in (
            "tra loi ngan gon",
            "ngan gon thoi",
            "toi thich",
            "minh thich",
            "toi muon ban",
            "luon tra loi",
        )
    ):
        if "ngan gon" in folded:
            found["preference:concise_replies"] = {
                "category": "preference",
                "memory_key": "preference:concise_replies",
                "content": f"Sở thích phản hồi: {cleaned[:260]}",
                "confidence": 0.95,
            }
        else:
            found["preference:communication_style"] = {
                "category": "preference",
                "memory_key": "preference:communication_style",
                "content": f"Sở thích cá nhân: {cleaned[:260]}",
                "confidence": 0.9,
            }

    # 3. Habits
    if any(
        k in folded
        for k in ("moi sang toi", "moi toi minh", "thoi quen cua toi", "toi thuong lam", "toi hay hoc luc")
    ):
        found["habit:daily_routine"] = {
            "category": "habit",
            "memory_key": "habit:daily_routine",
            "content": f"Thói quen làm việc: {cleaned[:260]}",
            "confidence": 0.88,
        }

    # 4. Priority rules
    if any(
        k in folded
        for k in ("uu tien hang dau", "quy tac uu tien", "luon uu tien", "quan trong nhat la")
    ):
        found["priority_rule:user_focus"] = {
            "category": "priority_rule",
            "memory_key": "priority_rule:user_focus",
            "content": f"Quy tắc ưu tiên: {cleaned[:260]}",
            "confidence": 0.93,
        }

    # 5. Explicit remember cues
    m_rem = re.search(
        r"(?:hay\s+)?(?:nho\s+giup\s+(?:toi|minh)|ghi\s+nho\s+(?:giup\s+)?(?:toi|minh)?|nho\s+rang)\s*[:,-]?\s*(.+)$",
        cleaned,
        flags=re.IGNORECASE,
    )
    if m_rem and not found:
        fact_body = m_rem.group(1).strip()
        if len(fact_body) >= 6:
            slug = normalize_memory_key(normalize_text(fact_body)[:36].replace(" ", "_"))
            found[f"fact:{slug}"] = {
                "category": "fact",
                "memory_key": f"fact:{slug}",
                "content": fact_body[:300],
                "confidence": 0.92,
            }

    return list(found.values())[:3]


async def extract_and_upsert_memories(
    session: AsyncSession,
    router: LLMRouter,
    *,
    user_id: uuid.UUID,
    user_message: str,
    source_channel: str,
    recorder: TelemetryRecorder | None = None,
) -> list[UserMemory]:
    """Extract and upsert durable user memories fail-safely after a non-blocked user turn."""
    blocked, _ = detect_prompt_injection(user_message)
    if blocked or not (user_message or "").strip():
        return []

    source = "telegram" if "telegram" in (source_channel or "").lower() else "web_chat"
    candidates: dict[str, dict[str, Any]] = {}

    for rule_item in extract_rule_memories(user_message):
        candidates[rule_item["memory_key"]] = rule_item

    if not isinstance(router.llm, StubProvider):
        try:
            existing_rows = await repository.list_user_memories(session, user_id=user_id, limit=25)
            existing_txt = (
                "\n".join(f"- {r.memory_key}: {r.content[:140]}" for r in existing_rows)
                if existing_rows
                else "(trống)"
            )
            extracted = await router.complete_structured(
                "liod_memory_extract",
                {
                    "source_channel": source,
                    "existing_memories": existing_txt,
                    "user_message": user_message[:1200],
                },
                LiodMemoryExtractOutput,
                trace=TraceContext(
                    trace_id=new_trace_id(),
                    graph_name="liod_agent",
                    node_name="extract_user_memories",
                ),
                recorder=recorder,
            )
            for item in extracted.memories[:3]:
                key = normalize_memory_key(item.memory_key)
                safe_content = redact_sensitive_output(item.content.strip())
                if safe_content:
                    candidates[key] = {
                        "category": item.category,
                        "memory_key": key,
                        "content": safe_content[:400],
                        "confidence": float(item.confidence),
                    }
        except (ProviderConfigError, ProviderError, LLMOutputError, LLMRouterError, Exception):
            logger.debug("LLM long-term memory extraction skipped; kept rule hits.", exc_info=True)

    if not candidates:
        return []

    saved: list[UserMemory] = []
    for item in list(candidates.values())[:3]:
        emb: list[float] | None = None
        try:
            [emb] = await router.embed(
                [item["content"]],
                trace=TraceContext(
                    trace_id=new_trace_id(),
                    graph_name="liod_agent",
                    node_name="embed_user_memory",
                ),
                recorder=recorder,
            )
        except Exception:
            logger.debug("Embedding for user memory '%s' skipped; saving text only.", item["memory_key"])

        row = await repository.upsert_user_memory(
            session,
            user_id=user_id,
            category=item["category"],
            memory_key=item["memory_key"],
            content=item["content"],
            source=source,
            confidence=item["confidence"],
            embedding=emb,
        )
        saved.append(row)
    return saved
