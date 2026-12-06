"""Authenticated Telemetry REST endpoints matching Contract v1.0."""

import calendar
from datetime import UTC, datetime, timedelta
from decimal import Decimal
import math
import re
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.agent_config.service import AgentConfigService
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.telemetry.schemas import (
    AgentTraceSchema,
    PagedAgentTracesSchema,
    ProviderUsageBreakdownSchema,
    TelemetrySummarySchema,
)
from app.modules.telemetry.service import TelemetryService

_MONTH_RE = re.compile(r"^(\d{4})-(\d{2})$")

router = APIRouter(
    prefix="/api/v1/telemetry",
    tags=["telemetry"],
    dependencies=[Depends(require_bearer_auth)],
)


def _month_bounds_utc(month_str: str | None, tz_name: str) -> tuple[str, datetime, datetime, int, Decimal]:
    tz = ZoneInfo(tz_name)
    now_local = datetime.now(UTC).astimezone(tz)
    if month_str is None:
        year, mon = now_local.year, now_local.month
        resolved = f"{year:04d}-{mon:02d}"
    else:
        match = _MONTH_RE.match(month_str.strip())
        if not match:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="month must follow YYYY-MM format.",
            )
        year, mon = int(match.group(1)), int(match.group(2))
        if not (1 <= mon <= 12):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="month must be between 01 and 12.",
            )
        resolved = f"{year:04d}-{mon:02d}"

    days_in_month = calendar.monthrange(year, mon)[1]
    start_local = datetime(year, mon, 1, 0, 0, 0, tzinfo=tz)
    end_local = start_local + timedelta(days=days_in_month)

    if year == now_local.year and mon == now_local.month:
        elapsed = max(Decimal((now_local - start_local).total_seconds()) / Decimal(86400), Decimal("1"))
    elif start_local < now_local:
        elapsed = Decimal(days_in_month)
    else:
        elapsed = Decimal(days_in_month)

    return resolved, start_local.astimezone(UTC), end_local.astimezone(UTC), days_in_month, elapsed


@router.get("/summary", response_model=TelemetrySummarySchema)
async def get_telemetry_summary(
    month: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TelemetrySummarySchema:
    """Return monthly trace stats, token totals, provider breakdown, and USD budget projection."""
    user_id = settings.corbenix_default_user_id
    resolved_month, start_utc, end_utc, days_in_month, elapsed_days = _month_bounds_utc(
        month, settings.timezone
    )

    budget_usd = await AgentConfigService(
        session, settings=settings, user_id=user_id
    ).get_monthly_budget()

    # Current-month helper ensures TelemetryService usage stays exercised on live requests.
    if month is None:
        _ = await TelemetryService(
            session,
            user_id=user_id,
            timezone=settings.timezone,
            budget_usd=budget_usd,
        ).monthly_cost()

    trace_rows = (
        await session.execute(
            select(AgentTrace.status, AgentTrace.latency_ms).where(
                AgentTrace.user_id == user_id,
                AgentTrace.created_at >= start_utc,
                AgentTrace.created_at < end_utc,
            )
        )
    ).all()

    total_traces = len(trace_rows)
    error_count = sum(1 for row_status, _ in trace_rows if row_status != "ok")
    latencies = sorted(int(lat) for _, lat in trace_rows)
    avg_latency = (sum(latencies) / total_traces) if total_traces else 0.0
    if latencies:
        p95_idx = max(0, min(len(latencies) - 1, math.ceil(0.95 * len(latencies)) - 1))
        p95_latency = float(latencies[p95_idx])
    else:
        p95_latency = 0.0

    usage_rows = (
        await session.execute(
            select(
                LlmUsageLog.provider,
                LlmUsageLog.model,
                func.count(LlmUsageLog.id).label("calls"),
                func.coalesce(func.sum(LlmUsageLog.tokens_in), 0).label("tokens_in"),
                func.coalesce(func.sum(LlmUsageLog.tokens_out), 0).label("tokens_out"),
                func.coalesce(func.sum(LlmUsageLog.estimated_cost_usd), 0).label("cost_usd"),
            )
            .where(
                LlmUsageLog.user_id == user_id,
                LlmUsageLog.created_at >= start_utc,
                LlmUsageLog.created_at < end_utc,
            )
            .group_by(LlmUsageLog.provider, LlmUsageLog.model)
            .order_by(func.coalesce(func.sum(LlmUsageLog.estimated_cost_usd), 0).desc())
        )
    ).all()

    by_provider = [
        ProviderUsageBreakdownSchema(
            provider=row.provider,
            model=row.model,
            calls=int(row.calls),
            tokens_in=int(row.tokens_in),
            tokens_out=int(row.tokens_out),
            cost_usd=float(Decimal(row.cost_usd)),
        )
        for row in usage_rows
    ]
    total_tokens_in = sum(item.tokens_in for item in by_provider)
    total_tokens_out = sum(item.tokens_out for item in by_provider)
    total_cost_dec = sum((Decimal(row.cost_usd) for row in usage_rows), Decimal("0"))
    projected_dec = (total_cost_dec / elapsed_days * Decimal(days_in_month)).quantize(
        Decimal("0.000001")
    )

    return TelemetrySummarySchema(
        month=resolved_month,
        total_traces=total_traces,
        error_count=error_count,
        avg_latency_ms=round(avg_latency, 2),
        p95_latency_ms=round(p95_latency, 2),
        total_tokens_in=total_tokens_in,
        total_tokens_out=total_tokens_out,
        total_cost_usd=float(total_cost_dec),
        monthly_budget_usd=float(budget_usd),
        projected_monthly_cost_usd=float(projected_dec),
        by_provider=by_provider,
    )


async def _enrich_traces_with_usage(
    session: AsyncSession, user_id: object, traces: list[AgentTrace]
) -> list[AgentTraceSchema]:
    trace_ids = list({t.trace_id for t in traces})
    usage_by_trace: dict[str, tuple[int, int, Decimal]] = {}
    usage_by_trace_model: dict[tuple[str, str, str], tuple[int, int, Decimal]] = {}
    if trace_ids:
        usage_rows = (
            await session.execute(
                select(
                    LlmUsageLog.trace_id,
                    LlmUsageLog.provider,
                    LlmUsageLog.model,
                    func.coalesce(func.sum(LlmUsageLog.tokens_in), 0).label("tokens_in"),
                    func.coalesce(func.sum(LlmUsageLog.tokens_out), 0).label("tokens_out"),
                    func.coalesce(func.sum(LlmUsageLog.estimated_cost_usd), 0).label("cost"),
                )
                .where(
                    LlmUsageLog.user_id == user_id,
                    LlmUsageLog.trace_id.in_(trace_ids),
                )
                .group_by(LlmUsageLog.trace_id, LlmUsageLog.provider, LlmUsageLog.model)
            )
        ).all()
        for tid, prov, mod, t_in, t_out, cost in usage_rows:
            in_val, out_val, cost_dec = int(t_in), int(t_out), Decimal(cost)
            usage_by_trace_model[(tid, prov, mod)] = (in_val, out_val, cost_dec)
            prev_in, prev_out, prev_cost = usage_by_trace.get(tid, (0, 0, Decimal("0")))
            usage_by_trace[tid] = (prev_in + in_val, prev_out + out_val, prev_cost + cost_dec)

    out_items: list[AgentTraceSchema] = []
    for t in traces:
        meta = t.trace_metadata or {}
        prov = meta.get("provider")
        mod = meta.get("model")
        matched = (
            usage_by_trace_model.get((t.trace_id, str(prov), str(mod)))
            if prov and mod
            else None
        ) or usage_by_trace.get(t.trace_id)
        out_items.append(
            AgentTraceSchema(
                id=t.id,
                trace_id=t.trace_id,
                span_id=t.span_id,
                parent_span_id=t.parent_span_id,
                graph_name=t.graph_name,
                node_name=t.node_name,
                prompt_name=t.prompt_name,
                prompt_version=t.prompt_version,
                prompt_hash=t.prompt_hash,
                status=t.status,
                latency_ms=t.latency_ms,
                tokens_in=matched[0] if matched is not None else None,
                tokens_out=matched[1] if matched is not None else None,
                estimated_cost_usd=float(matched[2]) if matched is not None else None,
                provider=prov,
                model=mod,
                created_at=t.created_at,
            )
        )
    return out_items


@router.get("/traces", response_model=list[AgentTraceSchema])
async def list_telemetry_traces(
    limit: int = Query(default=50, ge=1, le=200),
    trace_id: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[AgentTraceSchema]:
    """Return recent OTel-aligned agent execution trace spans with per-record token metrics."""
    user_id = settings.corbenix_default_user_id
    service = TelemetryService(session, user_id=user_id)
    traces = await service.recent_traces(limit=limit, trace_id=trace_id)
    return await _enrich_traces_with_usage(session, user_id, traces)


@router.get("/traces/paged", response_model=PagedAgentTracesSchema)
async def list_telemetry_traces_paged(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=50),
    trace_id: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> PagedAgentTracesSchema:
    """Return paginated trace spans (default 15/page, newest first) with per-record tokens."""
    user_id = settings.corbenix_default_user_id
    service = TelemetryService(session, user_id=user_id)
    rows, total = await service.paged_traces(page=page, page_size=page_size, trace_id=trace_id)
    items = await _enrich_traces_with_usage(session, user_id, rows)
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    return PagedAgentTracesSchema(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
