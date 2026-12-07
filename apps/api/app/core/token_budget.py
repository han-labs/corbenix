"""Deterministic Unicode/Vietnamese token estimator and context-window budget trimmer."""

from collections.abc import Sequence
from dataclasses import dataclass
import math
import unicodedata

DEFAULT_MAX_CONTEXT_TOKENS = 1800
MIN_PARTIAL_CHUNK_TOKENS = 60


@dataclass(frozen=True)
class BudgetChunk:
    """Retrieved context item candidate eligible for prompt assembly."""

    item_id: str
    title: str
    content: str
    score: float = 0.0


@dataclass(frozen=True)
class BudgetTrimResult:
    """Deterministic result from packing chunks within a context token budget."""

    selected_chunks: list[BudgetChunk]
    total_tokens: int
    dropped_count: int
    truncated: bool
    budget_tokens: int


def estimate_tokens(text: str) -> int:
    """Estimate BPE-style tokens cleanly across ASCII, Vietnamese diacritics, and CJK.

    Pure stdlib (no heavyweight model downloads):
    - ASCII letters/digits/punctuation count ~0.25 token/char (~4 chars/token)
    - Non-ASCII Latin letters (e.g. Vietnamese precomposed vowels) count ~0.42 token/char
    - Combining marks count ~0.22 token/char; CJK/emoji ideographs ~1.0 token/char
    """
    if not text or not text.strip():
        return 0

    units = 0.0
    for ch in text:
        code = ord(ch)
        cat = unicodedata.category(ch)
        if ch.isspace():
            units += 0.25
        elif code < 128:
            units += 0.25
        elif cat == "Mn":
            units += 0.22
        elif (
            0x4E00 <= code <= 0x9FFF
            or 0x3400 <= code <= 0x4DBF
            or 0x3040 <= code <= 0x30FF
            or 0xAC00 <= code <= 0xD7AF
            or code >= 0x1F300
        ):
            units += 1.0
        else:
            units += 0.42
    return max(1, math.ceil(units))


def _chunk_text_for_budget(chunk: BudgetChunk) -> str:
    return f"{chunk.title}\n{chunk.content}".strip()


def _truncate_body_to_tokens(title: str, body: str, max_chunk_tokens: int) -> str | None:
    """Fit `title + truncated body` inside `max_chunk_tokens` cleanly at sentence/word boundary."""
    stripped_body = " ".join(body.split())
    if not stripped_body:
        return None
    full_candidate = f"{title}\n{stripped_body}".strip()
    if estimate_tokens(full_candidate) <= max_chunk_tokens:
        return stripped_body

    # Binary search on word count so ellipsis output strictly obeys the budget.
    words = stripped_body.split(" ")
    lo, hi = 1, len(words)
    best: str | None = None
    while lo <= hi:
        mid = (lo + hi) // 2
        prefix = " ".join(words[:mid]).rstrip()
        # Snap back cleanly to a sentence boundary if one appears late in the prefix.
        candidate_body = f"{prefix}..."
        for sep in (". ", "? ", "! "):
            cut = prefix.rfind(sep)
            if cut > len(prefix) // 2:
                candidate_body = prefix[: cut + 1]
                break
        if estimate_tokens(f"{title}\n{candidate_body}".strip()) <= max_chunk_tokens:
            best = candidate_body
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def trim_context_chunks(
    chunks: Sequence[BudgetChunk],
    max_tokens: int = DEFAULT_MAX_CONTEXT_TOKENS,
) -> BudgetTrimResult:
    """Pack ranked chunks in priority order up to `max_tokens`, truncating at most the boundary chunk."""
    if max_tokens <= 0:
        raise ValueError("max_tokens must be positive.")

    selected: list[BudgetChunk] = []
    used_tokens = 0
    dropped = 0
    truncated = False

    for idx, chunk in enumerate(chunks):
        cost = estimate_tokens(_chunk_text_for_budget(chunk))
        if used_tokens + cost <= max_tokens:
            selected.append(chunk)
            used_tokens += cost
            continue

        remaining = max_tokens - used_tokens
        if remaining >= MIN_PARTIAL_CHUNK_TOKENS:
            partial_body = _truncate_body_to_tokens(chunk.title, chunk.content, remaining)
            if partial_body:
                partial_chunk = BudgetChunk(
                    item_id=chunk.item_id,
                    title=chunk.title,
                    content=partial_body,
                    score=chunk.score,
                )
                partial_cost = estimate_tokens(_chunk_text_for_budget(partial_chunk))
                if partial_cost <= remaining:
                    selected.append(partial_chunk)
                    used_tokens += partial_cost
                    truncated = True
                    dropped += len(chunks) - idx - 1
                    break

        dropped += len(chunks) - idx
        break

    return BudgetTrimResult(
        selected_chunks=selected,
        total_tokens=used_tokens,
        dropped_count=dropped,
        truncated=truncated,
        budget_tokens=max_tokens,
    )
