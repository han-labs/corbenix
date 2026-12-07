"""Pydantic v2 response schemas for the telemetry module."""

from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel

AiSurfaceStatusLiteral = Literal["active", "standby", "disabled", "error"]


class ProviderUsageBreakdownSchema(BaseModel):
    """Aggregated token & cost metrics per provider/model."""

    provider: str
    model: str
    calls: int
    tokens_in: int
    tokens_out: int
    cost_usd: float


class TelemetrySummarySchema(BaseModel):
    """Monthly telemetry summary matching `TelemetrySummary` in apps/web."""

    month: str
    total_traces: int
    error_count: int
    success_count: int = 0
    success_rate_pct: float = 0.0
    avg_latency_ms: float
    p95_latency_ms: float
    total_tokens_in: int
    total_tokens_out: int
    total_cost_usd: float
    monthly_budget_usd: float
    projected_monthly_cost_usd: float
    by_provider: list[ProviderUsageBreakdownSchema]


class AgentTraceSchema(BaseModel):
    """OTel-aligned trace span matching `AgentTraceItem` in apps/web."""

    id: uuid.UUID
    trace_id: str
    span_id: str
    parent_span_id: str | None = None
    graph_name: str
    node_name: str
    prompt_name: str | None = None
    prompt_version: str | None = None
    prompt_hash: str | None = None
    status: str
    latency_ms: int
    tokens_in: int | None = None
    tokens_out: int | None = None
    estimated_cost_usd: float | None = None
    provider: str | None = None
    model: str | None = None
    created_at: datetime


class PagedAgentTracesSchema(BaseModel):
    """Paginated response for `GET /api/v1/telemetry/traces/paged`."""

    items: list[AgentTraceSchema]
    total: int
    page: int
    page_size: int
    total_pages: int


class AiSurfaceItemSchema(BaseModel):
    """Live configuration + monthly telemetry metrics for one AI-powered surface in Corbenix."""

    id: str
    name: str
    area_label: str
    provider: str
    model: str
    status: AiSurfaceStatusLiteral
    enabled: bool
    backup_count: int
    calls_this_month: int
    error_count: int
    success_count: int = 0
    success_rate_pct: float = 0.0
    avg_latency_ms: float
    cost_usd: float
    notes: str


class AiSurfacesResponseSchema(BaseModel):
    """Response for `GET /api/v1/telemetry/ai-surfaces`."""

    month: str
    surfaces: list[AiSurfaceItemSchema]
