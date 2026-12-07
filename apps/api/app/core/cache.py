"""Lightweight pure-stdlib LRU + TTL in-process cache (`INV-5` & external-dep free)."""

from collections import OrderedDict
from collections.abc import Callable
from threading import RLock
import time
from typing import Generic, TypeVar

K = TypeVar("K")
V = TypeVar("V")


class TtlLruCache(Generic[K, V]):
    """Thread-safe bounded LRU cache with per-entry monotonic TTL expiration."""

    def __init__(
        self,
        *,
        max_size: int = 512,
        ttl_seconds: float = 1800.0,
        clock: Callable[[], float] | None = None,
    ) -> None:
        if max_size < 1:
            raise ValueError("max_size must be >= 1.")
        if ttl_seconds <= 0:
            raise ValueError("ttl_seconds must be > 0.")
        self._max_size = int(max_size)
        self._ttl_seconds = float(ttl_seconds)
        self._clock = clock or time.monotonic
        self._lock = RLock()
        self._entries: OrderedDict[K, tuple[float, V]] = OrderedDict()
        self._hits = 0
        self._misses = 0

    def get(self, key: K) -> V | None:
        """Fetch non-expired value and promote to MRU, or return None on miss/expiry."""
        with self._lock:
            now = self._clock()
            entry = self._entries.get(key)
            if entry is None:
                self._misses += 1
                return None
            expires_at, value = entry
            if expires_at <= now:
                del self._entries[key]
                self._misses += 1
                return None
            self._entries.move_to_end(key, last=True)
            self._hits += 1
            return value

    def set(self, key: K, value: V) -> None:
        """Insert or refresh `key` with a fresh TTL and evict LRU when exceeding `max_size`."""
        with self._lock:
            now = self._clock()
            self._prune_expired_unlocked(now)
            expires_at = now + self._ttl_seconds
            if key in self._entries:
                self._entries[key] = (expires_at, value)
                self._entries.move_to_end(key, last=True)
                return
            while len(self._entries) >= self._max_size:
                self._entries.popitem(last=False)
            self._entries[key] = (expires_at, value)

    def clear(self) -> None:
        """Remove all cached entries and reset hit/miss counters."""
        with self._lock:
            self._entries.clear()
            self._hits = 0
            self._misses = 0

    def stats(self) -> dict[str, int | float]:
        """Return non-expired size, bounds, and cache hit/miss metrics."""
        with self._lock:
            self._prune_expired_unlocked(self._clock())
            return {
                "size": len(self._entries),
                "max_size": self._max_size,
                "ttl_seconds": self._ttl_seconds,
                "hits": self._hits,
                "misses": self._misses,
            }

    def _prune_expired_unlocked(self, now: float) -> None:
        expired = [k for k, (exp, _v) in self._entries.items() if exp <= now]
        for k in expired:
            del self._entries[k]


EMBEDDING_CACHE: TtlLruCache[tuple[str, str, str], tuple[float, ...]] = TtlLruCache(
    max_size=512,
    ttl_seconds=1800.0,
)


def clear_embedding_cache() -> None:
    """Clear the shared in-process 768-d embedding cache (useful for isolated tests)."""
    EMBEDDING_CACHE.clear()


def get_embedding_cache_stats() -> dict[str, int | float]:
    """Inspect hit/miss and occupancy statistics for the shared embedding cache."""
    return EMBEDDING_CACHE.stats()


__all__ = [
    "EMBEDDING_CACHE",
    "TtlLruCache",
    "clear_embedding_cache",
    "get_embedding_cache_stats",
]
