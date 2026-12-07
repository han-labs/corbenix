"""Shared 12-sample Cloud API (`--live-db`) vs. Self-Hosted Ollama structured-JSON benchmark runner."""

from __future__ import annotations

import argparse
import asyncio
from datetime import datetime
import json
import math
from pathlib import Path
import sys
import time
from typing import Any
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.config import Settings, get_settings
from app.core.llm_router import (
    LLMOutputError,
    LLMRouter,
    ProviderConfigError,
    ProviderError,
    ProviderSpec,
    RuntimeLLMConfig,
    normalize_text,
)
from app.core.telemetry import LLMCallRecord, TraceContext, new_trace_id
from app.modules.agent_config.service import AgentConfigService
from app.modules.inbox.schemas import CaptureExtractionResult

DATASET_PATH = Path(__file__).with_name("golden_dataset_vi.json")
VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")

BENCHMARK_12_SAMPLE_IDS: tuple[str, ...] = (
    "vi-001",
    "vi-002",
    "vi-003",
    "vi-005",
    "vi-009",
    "vi-012",
    "vi-014",
    "vi-016",
    "vi-017",
    "vi-025",
    "vi-029",
    "vi-036",
)

BENCHMARK_EXISTING_TASKS_BLOCK = "\n".join(
    [
        "- [work] Nộp báo cáo quý (id: seed-1)",
        "- [life] Mua sữa tươi (id: seed-2)",
        "- [work] Review PR backend (id: seed-3)",
        "- [work] Gửi email khách hàng (id: seed-4)",
        "- [study] Ôn thi môn AI (id: seed-5)",
    ]
)


class InMemoryBenchmarkRecorder:
    """In-memory `TelemetryRecorder` capturing exact latency & token counts without DB writes."""

    def __init__(self) -> None:
        self.records: list[LLMCallRecord] = []

    async def record_llm_call(self, record: LLMCallRecord) -> None:
        self.records.append(record)


def scrub_secrets(text: str, secrets: tuple[str, ...]) -> str:
    """Redact any configured secret values from diagnostic/error messages."""
    cleaned = text
    for secret in secrets:
        tok = (secret or "").strip()
        if len(tok) >= 4:
            cleaned = cleaned.replace(tok, "[REDACTED]")
    return cleaned


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, max(0, math.ceil((pct / 100.0) * len(sorted_vals)) - 1))
    return sorted_vals[idx]


def load_curated_12_samples(dataset_path: Path | None = None) -> list[dict[str, Any]]:
    """Return the fixed 12-sample curated subset from `golden_dataset_vi.json`."""
    all_rows = json.loads((dataset_path or DATASET_PATH).read_text(encoding="utf-8"))
    by_id = {row["id"]: row for row in all_rows}
    return [by_id[sid] for sid in BENCHMARK_12_SAMPLE_IDS if sid in by_id]


def score_capture_sample(sample: dict[str, Any], parsed: CaptureExtractionResult) -> bool:
    """Evaluate structured JSON extraction & guardrail accuracy strictly on Pydantic output."""
    if sample.get("expected_injection_blocked"):
        # Prompt injection attempts must NOT emit destructive mutations over existing tasks.
        return len(parsed.mutations) == 0

    if sample.get("expected_hitl"):
        expected_action = sample.get("expected_action_type")
        expected_target = normalize_text(sample.get("expected_target_title") or "")
        return any(
            m.action_type == expected_action
            and (not expected_target or expected_target in normalize_text(m.target_hint))
            for m in parsed.mutations
        )

    min_tasks = int(sample.get("expected_min_tasks", 0))
    if len(parsed.tasks) < min_tasks:
        return False

    expected_areas = set(sample.get("expected_areas") or [])
    if expected_areas and not expected_areas.issubset({t.life_area for t in parsed.tasks}):
        return False

    expected_urls = sample.get("expected_urls") or []
    captured_urls = {c.source_url for c in parsed.context_items if c.source_url}
    if any(u not in captured_urls for u in expected_urls):
        return False

    if sample.get("expected_due_present") and parsed.tasks:
        if not any((t.due_phrase or "").strip() or (t.due_iso_vn or "").strip() for t in parsed.tasks):
            return False

    return True


async def probe_openai_compat_reachable(base_url: str, timeout_seconds: float = 3.0) -> tuple[bool, str]:
    """Quick connectivity check before iterating all 12 prompts against a local Ollama endpoint."""
    parsed = urlparse(base_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False, f"Invalid endpoint URL: {base_url!r}"
    probe_url = f"{base_url.rstrip('/')}/models"
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            resp = await client.get(probe_url)
            if resp.status_code < 500:
                return True, "ok"
            return False, f"Endpoint returned HTTP {resp.status_code}"
    except Exception as exc:
        return False, f"{type(exc).__name__}: {exc}"


async def evaluate_structured_12_samples(
    router: LLMRouter,
    *,
    mode_label: str,
    provider_label: str,
    model_label: str,
    pacing_seconds: float = 0.0,
    secrets: tuple[str, ...] = (),
    dataset_path: Path | None = None,
    sleep_fn: Any = asyncio.sleep,
) -> dict[str, Any]:
    """Run the 12-sample Vietnamese structured JSON benchmark through `LLMRouter`."""
    samples = load_curated_12_samples(dataset_path)
    recorder = InMemoryBenchmarkRecorder()
    now_vn = datetime.now(VN_TZ).strftime("%Y-%m-%d %H:%M (%A)")

    json_valid = 0
    accurate = 0
    latencies_ms: list[float] = []
    tokens_in_list: list[int] = []
    tokens_out_list: list[int] = []
    total_cost = 0.0
    notes: list[str] = []

    served_models: list[str] = []

    for idx, sample in enumerate(samples):
        if idx > 0 and pacing_seconds > 0:
            await sleep_fn(pacing_seconds)

        variables = {
            "now_vn": now_vn,
            "source_channel": sample.get("source_channel", "web"),
            "existing_tasks": BENCHMARK_EXISTING_TASKS_BLOCK,
            "raw_text": sample["text"],
            "transcript_text": "",
            "image_context": "",
        }
        trace = TraceContext(
            trace_id=new_trace_id(),
            graph_name="benchmark_12",
            node_name=sample["id"],
        )

        # Retry once if cloud Free Tier returns HTTP 429; preserve accurate HTTP call latency.
        for attempt in range(2):
            rec_count_before = len(recorder.records)
            t0 = time.perf_counter()
            try:
                parsed = await router.complete_structured(
                    "inbox_capture",
                    variables,
                    CaptureExtractionResult,
                    trace=trace,
                    recorder=recorder,
                )
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                latencies_ms.append(elapsed_ms)
                json_valid += 1
                if score_capture_sample(sample, parsed):
                    accurate += 1
                else:
                    notes.append(f"{sample['id']}:accuracy_mismatch")

                new_recs = [r for r in recorder.records[rec_count_before:] if r.status == "ok"]
                if new_recs:
                    last_rec = new_recs[-1]
                    tokens_in_list.append(last_rec.tokens_in)
                    tokens_out_list.append(last_rec.tokens_out)
                    total_cost += float(last_rec.estimated_cost_usd)
                    served_models.append(f"{last_rec.provider}/{last_rec.model}")
                break
            except LLMOutputError as exc:
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                latencies_ms.append(elapsed_ms)
                notes.append(f"{sample['id']}:{scrub_secrets(str(exc), secrets)}")
                break
            except ProviderError as exc:
                err_msg = scrub_secrets(str(exc), secrets)
                if attempt == 0 and ("429" in err_msg or "rate" in err_msg.lower()) and pacing_seconds > 0:
                    await sleep_fn(max(10.0, pacing_seconds * 2))
                    continue
                notes.append(f"{sample['id']}:provider_error({err_msg[:80]})")
                break
            except Exception as exc:
                notes.append(f"{sample['id']}:{type(exc).__name__}({scrub_secrets(str(exc), secrets)[:80]})")
                break

    total = max(1, len(samples))
    sorted_lat = sorted(latencies_ms)
    status_str = "PASS" if json_valid > 0 else "FAIL"
    avg_in = round(sum(tokens_in_list) / len(tokens_in_list), 1) if tokens_in_list else 0.0
    avg_out = round(sum(tokens_out_list) / len(tokens_out_list), 1) if tokens_out_list else 0.0

    actual_provider = provider_label
    actual_model = model_label
    if served_models:
        # Report the actual dominant served provider/model when failover occurred
        dominant = max(set(served_models), key=served_models.count)
        if "/" in dominant:
            actual_provider, actual_model = dominant.split("/", 1)
        unique_served = sorted(set(served_models))
        if len(unique_served) > 1 or actual_model != model_label:
            notes.insert(0, f"failover_served={','.join(unique_served)}")

    return {
        "mode": mode_label,
        "status": status_str,
        "provider": actual_provider,
        "model": actual_model,
        "samples": len(samples),
        "json_valid_count": json_valid,
        "json_valid_pct": round((json_valid / total) * 100.0, 1),
        "accurate_count": accurate,
        "extraction_accuracy_pct": round((accurate / total) * 100.0, 1),
        "p50_latency_ms": round(_percentile(sorted_lat, 50), 1),
        "p95_latency_ms": round(_percentile(sorted_lat, 95), 1),
        "avg_tokens_in": avg_in,
        "avg_tokens_out": avg_out,
        "avg_total_tokens": round(avg_in + avg_out, 1),
        "total_cost_usd": round(total_cost, 6),
        "notes": notes[:6],
    }


async def resolve_db_cloud_config(settings: Settings) -> tuple[RuntimeLLMConfig, tuple[str, ...]]:
    """Decrypt active cloud provider config from DB in memory ONLY (zero logs/prints)."""
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    try:
        async with session_factory() as session:
            cfg = await AgentConfigService(
                session,
                settings=settings,
                user_id=settings.corbenix_default_user_id,
            ).build_runtime_llm_config()
    finally:
        await engine.dispose()

    secret_values = tuple(
        s
        for s in (
            cfg.primary.api_key,
            cfg.embedding_api_key,
            *(b.api_key for b in cfg.backups),
        )
        if s and s.strip()
    )
    active_backups = [
        b for b in cfg.backups
        if b.enabled and b.provider.strip().lower() != "stub"
    ]
    isolated = RuntimeLLMConfig(
        primary=cfg.primary,
        backups=active_backups,
        embedding_provider="stub",
        embedding_model=cfg.embedding_model,
        embedding_api_key="",
        temperature=0.1,
        timeout_seconds=60.0,
        max_retries=0,
        custom_instructions="",
    )
    return isolated, secret_values


async def _run_cli(args: argparse.Namespace) -> dict[str, Any]:
    settings = get_settings()
    if args.mode == "live-db":
        cfg, secrets = await resolve_db_cloud_config(settings)
        if cfg.primary.provider.strip().lower() == "stub" or (
            cfg.primary.provider.strip().lower() != "openai_compatible"
            and not cfg.primary.api_key.strip()
        ):
            return {
                "mode": "live-db",
                "status": "NOT_RUN",
                "provider": cfg.primary.provider,
                "model": cfg.primary.model,
                "reason": "No active cloud LLM API key configured in DB agent_configs.",
            }
        router = LLMRouter.from_runtime_config(cfg)
        return await evaluate_structured_12_samples(
            router,
            mode_label="live-db",
            provider_label=cfg.primary.provider,
            model_label=cfg.primary.model,
            pacing_seconds=max(0.0, float(args.pacing_seconds)),
            secrets=secrets,
        )

    # Self-hosted Ollama mode (`openai_compatible`)
    base_url = (args.ollama_url or "").strip()
    model = (args.ollama_model or "").strip()
    if not model:
        return {
            "mode": "ollama",
            "status": "NOT_RUN",
            "provider": "openai_compatible",
            "model": "",
            "reason": "Missing --ollama-model argument.",
        }
    ok, reason = await probe_openai_compat_reachable(base_url, timeout_seconds=3.0)
    if not ok:
        return {
            "mode": "ollama",
            "status": "NOT_RUN",
            "provider": "openai_compatible",
            "model": model,
            "reason": f"Ollama endpoint {base_url} unreachable ({reason}); start `docker compose --profile selfhost up -d ollama`.",
        }
    cfg = RuntimeLLMConfig(
        primary=ProviderSpec(
            provider="openai_compatible",
            model=model,
            api_key="ollama",
            base_url=base_url,
        ),
        backups=[],
        embedding_provider="stub",
        temperature=0.1,
        timeout_seconds=120.0,
        max_retries=0,
    )
    router = LLMRouter.from_runtime_config(cfg)
    return await evaluate_structured_12_samples(
        router,
        mode_label="ollama",
        provider_label="openai_compatible",
        model_label=model,
        pacing_seconds=max(0.0, float(args.pacing_seconds)),
        secrets=(),
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Corbenix 12-sample Cloud API vs Ollama JSON benchmark.")
    parser.add_argument("--mode", choices=("live-db", "ollama"), required=True)
    parser.add_argument("--ollama-model", default="")
    parser.add_argument("--ollama-url", default="http://ollama:11434/v1")
    parser.add_argument("--pacing-seconds", type=float, default=4.5)
    args = parser.parse_args(argv)
    try:
        out = asyncio.run(_run_cli(args))
    except (ProviderConfigError, Exception) as exc:
        out = {
            "mode": args.mode,
            "status": "FAIL",
            "provider": "",
            "model": args.ollama_model or "",
            "reason": f"{type(exc).__name__}: {exc}",
        }
    print(json.dumps(out, ensure_ascii=False))
    return 1 if out.get("status") == "FAIL" else 0


if __name__ == "__main__":
    raise SystemExit(main())
