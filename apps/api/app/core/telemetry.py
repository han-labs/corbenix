"""OTel-aligned telemetry primitives: ids, call records, and pricing estimation.

Persistence lives in `app.modules.telemetry`; this module is dependency-free so that
`core` never imports business modules.
"""

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
import secrets
from typing import Any, Protocol

import yaml

PRICING_PATH = Path(__file__).with_name("pricing.yaml")
_COST_QUANT = Decimal("0.000001")  # matches Numeric(10, 6)
_PER_MILLION = Decimal(1_000_000)


def new_trace_id() -> str:
    """W3C-style 128-bit trace id (32 lowercase hex chars)."""
    return secrets.token_hex(16)


def new_span_id() -> str:
    """W3C-style 64-bit span id (16 lowercase hex chars)."""
    return secrets.token_hex(8)


@dataclass
class TraceContext:
    """Identifies the graph/node a call belongs to."""

    graph_name: str = "adhoc"
    node_name: str = "unnamed"
    trace_id: str = field(default_factory=new_trace_id)
    parent_span_id: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class LLMCallRecord:
    """One LLM/embedding invocation, ready to be persisted as trace span + usage log."""

    trace_id: str
    span_id: str
    parent_span_id: str | None
    graph_name: str
    node_name: str
    provider: str
    model: str
    latency_ms: int
    tokens_in: int
    tokens_out: int
    estimated_cost_usd: Decimal
    status: str = "ok"
    prompt_name: str | None = None
    prompt_version: str | None = None
    prompt_hash: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


class TelemetryRecorder(Protocol):
    """Anything able to persist an `LLMCallRecord` (implemented by TelemetryService)."""

    async def record_llm_call(self, record: LLMCallRecord) -> None: ...


class PricingTable:
    """Cost estimator backed by `pricing.yaml`."""

    def __init__(self, models: dict[str, tuple[Decimal, Decimal]], default: tuple[Decimal, Decimal]):
        self._models = models
        self._default = default

    @classmethod
    def load(cls, path: Path | str | None = None) -> "PricingTable":
        raw = yaml.safe_load(Path(path or PRICING_PATH).read_text(encoding="utf-8")) or {}

        def pair(entry: dict[str, Any]) -> tuple[Decimal, Decimal]:
            return (
                Decimal(str(entry.get("input_per_1m", 0))),
                Decimal(str(entry.get("output_per_1m", 0))),
            )

        models = {key: pair(val) for key, val in (raw.get("models") or {}).items()}
        return cls(models, pair(raw.get("default") or {}))

    def is_known(self, provider: str, model: str) -> bool:
        return f"{provider}/{model}" in self._models

    def estimate(self, provider: str, model: str, tokens_in: int, tokens_out: int) -> Decimal:
        """Estimated USD cost, rounded to 6 decimals. Negative token counts are rejected."""
        if tokens_in < 0 or tokens_out < 0:
            raise ValueError("Token counts must be non-negative.")
        price_in, price_out = self._models.get(f"{provider}/{model}", self._default)
        cost = (Decimal(tokens_in) * price_in + Decimal(tokens_out) * price_out) / _PER_MILLION
        return cost.quantize(_COST_QUANT, rounding=ROUND_HALF_UP)
