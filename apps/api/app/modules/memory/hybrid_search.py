"""Hybrid retrieval math: query tokenization, vector floor, and Reciprocal Rank Fusion."""

from collections.abc import Hashable, Sequence
from dataclasses import dataclass
import re
from typing import TypeVar


RRF_K = 60
# Default cosine floor; each embedding provider may expose similarity_floor to override it
# (cosine scales differ per model, so it must be calibrated per provider).
VECTOR_SIMILARITY_FLOOR = 0.25
CANDIDATE_POOL = 50

# Common Vietnamese function words. Matched on the ACCENTED form only: folding would collide with
# content words (e.g. "có" vs "cơ"/"cò"), and unaccented typing is ambiguous so it is kept.
_STOPWORDS = frozenset(
    "và của cho là các những một có được trong với để này đó khi tôi mình sẽ đã đang thì mà hay hoặc "
    "như từ đến ở về".split()
)
_TOKEN_RE = re.compile(r"[^\W_]+", re.UNICODE)

K = TypeVar("K", bound=Hashable)


def query_tokens(query: str) -> list[str]:
    """Lowercased unicode word tokens (diacritics kept; SQL folds them via corbenix_unaccent)."""
    seen: dict[str, None] = {}
    for token in _TOKEN_RE.findall(query.lower()):
        if len(token) < 2 or token in _STOPWORDS:
            continue
        seen.setdefault(token)
    return list(seen)


def build_tsquery(query: str) -> str:
    """OR-joined token query. Tokens are `[^\\W_]+` only, so no tsquery syntax can be injected."""
    return " | ".join(query_tokens(query))


def rrf_fuse(rankings: Sequence[Sequence[K]], k: int = RRF_K) -> dict[K, float]:
    """Reciprocal Rank Fusion: score(d) = sum over lists of 1 / (k + rank), rank starting at 1."""
    if k <= 0:
        raise ValueError("RRF k must be positive.")
    scores: dict[K, float] = {}
    for ranking in rankings:
        for position, key in enumerate(ranking, start=1):
            scores[key] = scores.get(key, 0.0) + 1.0 / (k + position)
    return scores


@dataclass(frozen=True)
class FusedHit:
    key: object
    score: float
    fts_rank: float | None
    vector_similarity: float | None

    @property
    def matched_by(self) -> list[str]:
        out = []
        if self.fts_rank is not None:
            out.append("fts")
        if self.vector_similarity is not None:
            out.append("vector")
        return out
