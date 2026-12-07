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
    AiSurfaceItemSchema,
    AiSurfacesResponseSchema,
    AiSurfaceStatusLiteral,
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


def _calc_success_metrics(total: int, errors: int) -> tuple[int, float]:
    if total <= 0:
        return 0, 0.0
    success_count = max(0, total - errors)
    rate_pct = round((success_count / total) * 100.0, 1)
    return success_count, rate_pct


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
    success_count, success_rate_pct = _calc_success_metrics(total_traces, error_count)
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
        success_count=success_count,
        success_rate_pct=success_rate_pct,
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


def _classify_trace_surface(graph_name: str, node_name: str) -> str:
    g = (graph_name or "").strip().lower()
    n = (node_name or "").strip().lower()
    if g == "liod_agent" or g.startswith("liod"):
        return "liod_chat"
    if n == "transcribe_audio":
        return "voice_stt"
    if g == "memory" or n in ("embed_context_item", "embed_query", "embed"):
        return "semantic_search"
    if g.startswith("digest"):
        return "digest_curator"
    if g.startswith("rhythm") or g.startswith("telegram"):
        return "daily_rhythm"
    if g.startswith("sandbox"):
        return "sandbox_agent"
    return "quick_capture"


def _resolve_surface_status(
    enabled: bool, provider: str, has_credentials: bool, backup_count: int = 0
) -> AiSurfaceStatusLiteral:
    if not enabled:
        return "disabled"
    if provider == "stub":
        return "standby"
    if not has_credentials and backup_count == 0:
        return "error"
    return "active"


@router.get("/ai-surfaces", response_model=AiSurfacesResponseSchema)
async def get_telemetry_ai_surfaces(
    month: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AiSurfacesResponseSchema:
    """Return live status and real monthly telemetry aggregates for all 6 AI surfaces."""
    user_id = settings.corbenix_default_user_id
    resolved_month, start_utc, end_utc, _days, _elapsed = _month_bounds_utc(
        month, settings.timezone
    )

    cfg = await AgentConfigService(
        session, settings=settings, user_id=user_id
    ).get_config()

    trace_rows = (
        await session.execute(
            select(
                AgentTrace.trace_id,
                AgentTrace.graph_name,
                AgentTrace.node_name,
                AgentTrace.status,
                AgentTrace.latency_ms,
                AgentTrace.trace_metadata,
            ).where(
                AgentTrace.user_id == user_id,
                AgentTrace.created_at >= start_utc,
                AgentTrace.created_at < end_utc,
            )
        )
    ).all()

    usage_rows = (
        await session.execute(
            select(
                LlmUsageLog.trace_id,
                LlmUsageLog.provider,
                LlmUsageLog.model,
                func.coalesce(func.sum(LlmUsageLog.estimated_cost_usd), 0).label("cost_usd"),
            )
            .where(
                LlmUsageLog.user_id == user_id,
                LlmUsageLog.created_at >= start_utc,
                LlmUsageLog.created_at < end_utc,
            )
            .group_by(LlmUsageLog.trace_id, LlmUsageLog.provider, LlmUsageLog.model)
        )
    ).all()

    cost_by_key: dict[tuple[str, str, str], Decimal] = {}
    cost_by_trace: dict[str, Decimal] = {}
    for row in usage_rows:
        c = Decimal(row.cost_usd)
        cost_by_key[(row.trace_id, row.provider, row.model)] = c
        cost_by_trace[row.trace_id] = cost_by_trace.get(row.trace_id, Decimal("0")) + c

    buckets: dict[str, dict[str, object]] = {
        sid: {"calls": 0, "errors": 0, "lat_sum": 0, "cost": Decimal("0"), "seen": set()}
        for sid in (
            "quick_capture",
            "voice_stt",
            "semantic_search",
            "digest_curator",
            "daily_rhythm",
            "sandbox_agent",
            "liod_chat",
        )
    }

    for tid, g_name, n_name, row_status, latency_ms, meta in trace_rows:
        sid = _classify_trace_surface(g_name, n_name)
        bucket = buckets[sid]
        bucket["calls"] = int(bucket["calls"]) + 1  # type: ignore[arg-type]
        if row_status != "ok":
            bucket["errors"] = int(bucket["errors"]) + 1  # type: ignore[arg-type]
        bucket["lat_sum"] = int(bucket["lat_sum"]) + int(latency_ms)  # type: ignore[arg-type]
        meta_dict = meta or {}
        prov = meta_dict.get("provider")
        mod = meta_dict.get("model")
        seen: set[tuple[str, str | None, str | None]] = bucket["seen"]  # type: ignore[assignment]
        if prov and mod and (tid, str(prov), str(mod)) in cost_by_key:
            key = (tid, str(prov), str(mod))
            if key not in seen:
                seen.add(key)
                bucket["cost"] = Decimal(bucket["cost"]) + cost_by_key[key]  # type: ignore[arg-type]
        elif tid in cost_by_trace:
            fb_key = (tid, None, None)
            if fb_key not in seen:
                seen.add(fb_key)
                bucket["cost"] = Decimal(bucket["cost"]) + cost_by_trace[tid]  # type: ignore[arg-type]

    def _stats(sid: str) -> tuple[int, int, int, float, float, float]:
        b = buckets[sid]
        calls = int(b["calls"])  # type: ignore[arg-type]
        errors = int(b["errors"])  # type: ignore[arg-type]
        ok_cnt, ok_pct = _calc_success_metrics(calls, errors)
        avg_lat = round(int(b["lat_sum"]) / calls, 2) if calls > 0 else 0.0  # type: ignore[arg-type]
        cost = float(Decimal(b["cost"]).quantize(Decimal("0.000001")))  # type: ignore[arg-type]
        return calls, errors, ok_cnt, ok_pct, avg_lat, cost

    integ_map = {item.id: item for item in cfg.tool_integrations}
    enabled_backups = sum(1 for b in cfg.backup_providers if b.enabled)
    has_primary_creds = cfg.has_primary_api_key or (
        cfg.primary_provider == "openai_compatible" and bool(cfg.primary_base_url)
    )
    has_emb_creds = (
        bool(settings.gemini_api_key.strip())
        or (cfg.primary_provider == "gemini" and cfg.has_primary_api_key)
        or any(
            b.provider == "gemini" and b.enabled and b.has_api_key
            for b in cfg.backup_providers
        )
    )

    qc_enabled = integ_map["inbox_capture"].enabled if "inbox_capture" in integ_map else True
    qc_calls, qc_errs, qc_ok, qc_pct, qc_lat, qc_cost = _stats("quick_capture")
    qc_status = _resolve_surface_status(
        qc_enabled, cfg.primary_provider, has_primary_creds, enabled_backups
    )

    stt_enabled = integ_map["voice_stt"].enabled if "voice_stt" in integ_map else True
    stt_calls, stt_errs, stt_ok, stt_pct, stt_lat, stt_cost = _stats("voice_stt")
    stt_status = _resolve_surface_status(stt_enabled, cfg.stt_provider, cfg.has_stt_api_key)

    emb_calls, emb_errs, emb_ok, emb_pct, emb_lat, emb_cost = _stats("semantic_search")
    emb_status = _resolve_surface_status(True, cfg.embedding_provider, has_emb_creds)

    dg_enabled = integ_map["digest_curator"].enabled if "digest_curator" in integ_map else True
    dg_calls, dg_errs, dg_ok, dg_pct, dg_lat, dg_cost = _stats("digest_curator")
    dg_status = _resolve_surface_status(
        dg_enabled, cfg.primary_provider, has_primary_creds, enabled_backups
    )

    dr_enabled = integ_map["daily_rhythm"].enabled if "daily_rhythm" in integ_map else True
    dr_calls, dr_errs, dr_ok, dr_pct, dr_lat, dr_cost = _stats("daily_rhythm")
    if not dr_enabled:
        dr_status: AiSurfaceStatusLiteral = "disabled"
        dr_notes = "Điểm tin sáng / tối đang được tắt trong phần Tích hợp."
    elif cfg.telegram_enabled:
        dr_status = "active" if cfg.has_telegram_bot_token else "error"
        dr_notes = (
            f"Kênh Telegram bật ({cfg.telegram_chat_id or 'chưa gắn chat ID'}); "
            f"lịch {cfg.morning_briefing_time} / {cfg.evening_wrapup_time}."
            if cfg.has_telegram_bot_token
            else "Telegram đang bật nhưng chưa lưu Bot Token."
        )
    else:
        dr_status = "standby"
        dr_notes = (
            f"Điểm tin chạy trên Web ({cfg.morning_briefing_time} / {cfg.evening_wrapup_time}); "
            "kênh Telegram chưa bật."
        )

    sb_calls, sb_errs, sb_ok, sb_pct, sb_lat, sb_cost = _stats("sandbox_agent")
    sb_status = _resolve_surface_status(
        True, cfg.primary_provider, has_primary_creds, enabled_backups
    )

    lc_calls, lc_errs, lc_ok, lc_pct, lc_lat, lc_cost = _stats("liod_chat")
    lc_status = _resolve_surface_status(
        True, cfg.primary_provider, has_primary_creds, enabled_backups
    )

    surfaces = [
        AiSurfaceItemSchema(
            id="quick_capture",
            name="Nhập nhanh & Tách việc",
            area_label="Bảng việc",
            provider=cfg.primary_provider,
            model=cfg.primary_model,
            status=qc_status,
            enabled=qc_enabled,
            backup_count=enabled_backups,
            calls_this_month=qc_calls,
            error_count=qc_errs,
            success_count=qc_ok,
            success_rate_pct=qc_pct,
            avg_latency_ms=qc_lat,
            cost_usd=qc_cost,
            notes=(
                "Đã tắt phân tách tự động bằng AI."
                if not qc_enabled
                else f"Dùng model chính ({enabled_backups} dự phòng sẵn sàng)."
                if cfg.primary_provider != "stub"
                else "Đang chạy chế độ ngoại tuyến (Stub)."
            ),
        ),
        AiSurfaceItemSchema(
            id="voice_stt",
            name="Giọng nói (STT)",
            area_label="Bảng việc",
            provider=cfg.stt_provider,
            model=cfg.stt_model,
            status=stt_status,
            enabled=stt_enabled,
            backup_count=0,
            calls_this_month=stt_calls,
            error_count=stt_errs,
            success_count=stt_ok,
            success_rate_pct=stt_pct,
            avg_latency_ms=stt_lat,
            cost_usd=stt_cost,
            notes=(
                "Chuyển giọng nói đang tắt."
                if not stt_enabled
                else "Chế độ ngoại tuyến (Stub); nối Groq Whisper để đọc âm thanh thật."
                if cfg.stt_provider == "stub"
                else "Sẵn sàng nhận diện giọng nói Groq Whisper."
                if cfg.has_stt_api_key
                else "Thiếu Groq API Key cho nhận diện giọng nói."
            ),
        ),
        AiSurfaceItemSchema(
            id="semantic_search",
            name="Tìm kiếm ngữ nghĩa",
            area_label="Kho ngữ cảnh",
            provider=cfg.embedding_provider,
            model=cfg.embedding_model,
            status=emb_status,
            enabled=True,
            backup_count=0,
            calls_this_month=emb_calls,
            error_count=emb_errs,
            success_count=emb_ok,
            success_rate_pct=emb_pct,
            avg_latency_ms=emb_lat,
            cost_usd=emb_cost,
            notes=(
                "Vector 768d ngoại tuyến (Stub) + Full-Text tiếng Việt."
                if cfg.embedding_provider == "stub"
                else "Embedding Gemini kết hợp pgvector & FTS tiếng Việt."
            ),
        ),
        AiSurfaceItemSchema(
            id="digest_curator",
            name="Lọc & Tóm tắt Bảng tin",
            area_label="Bảng tin",
            provider=cfg.primary_provider,
            model=cfg.primary_model,
            status=dg_status,
            enabled=dg_enabled,
            backup_count=enabled_backups,
            calls_this_month=dg_calls,
            error_count=dg_errs,
            success_count=dg_ok,
            success_rate_pct=dg_pct,
            avg_latency_ms=dg_lat,
            cost_usd=dg_cost,
            notes=(
                "Tóm tắt Bảng tin đang tắt trong phần Tích hợp."
                if not dg_enabled
                else "Cửa sổ lưu giữ 3 ngày (bài Đã lưu giữ vĩnh viễn)."
            ),
        ),
        AiSurfaceItemSchema(
            id="daily_rhythm",
            name="Điểm tin ngày & Telegram",
            area_label="Kênh nhắc việc",
            provider="telegram" if cfg.telegram_enabled else cfg.primary_provider,
            model=(cfg.telegram_chat_id or "Telegram Bot") if cfg.telegram_enabled else cfg.primary_model,
            status=dr_status,
            enabled=dr_enabled,
            backup_count=0,
            calls_this_month=dr_calls,
            error_count=dr_errs,
            success_count=dr_ok,
            success_rate_pct=dr_pct,
            avg_latency_ms=dr_lat,
            cost_usd=dr_cost,
            notes=dr_notes,
        ),
        AiSurfaceItemSchema(
            id="sandbox_agent",
            name="Kiểm tra nhanh (Sandbox)",
            area_label="AI Agent",
            provider=cfg.primary_provider,
            model=cfg.primary_model,
            status=sb_status,
            enabled=True,
            backup_count=enabled_backups,
            calls_this_month=sb_calls,
            error_count=sb_errs,
            success_count=sb_ok,
            success_rate_pct=sb_pct,
            avg_latency_ms=sb_lat,
            cost_usd=sb_cost,
            notes=f"Thử nhanh 1 lượt với phong cách {cfg.response_style}, ngôn ngữ {cfg.language}.",
        ),
        AiSurfaceItemSchema(
            id="liod_chat",
            name="Trò chuyện với Liod",
            area_label="Bảng việc",
            provider=cfg.primary_provider,
            model=cfg.primary_model,
            status=lc_status,
            enabled=True,
            backup_count=enabled_backups,
            calls_this_month=lc_calls,
            error_count=lc_errs,
            success_count=lc_ok,
            success_rate_pct=lc_pct,
            avg_latency_ms=lc_lat,
            cost_usd=lc_cost,
            notes=(
                "LangGraph ReAct + 8 công cụ thực thi (HITL cho thao tác sửa/xóa); "
                f"ngôn ngữ {cfg.language}."
            ),
        ),
    ]

    return AiSurfacesResponseSchema(month=resolved_month, surfaces=surfaces)
