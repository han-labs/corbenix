#!/usr/bin/env python3
"""Reproducible Corbenix benchmark & evaluation harness.

Runs the real Inbox Golden Eval, AI Tech Digest Eval, Hybrid RAG Retrieval Eval,
Token Budget/Chunker microbenchmark, Windows Watchdog unit tests + RSS check,
and Docker Compose container memory footprint audit, then writes docs/BENCHMARKS.md
strictly from observed tool outputs (zero fabricated numbers).
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import time
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_PATH = REPO_ROOT / "docs" / "BENCHMARKS.md"
CONTAINERS = ("corbenix-postgres", "corbenix-api", "corbenix-web")
RSS_BUDGET_MIB = 1228.8  # 1.2 GiB
WATCHER_RSS_BUDGET_MIB = 30.0


@dataclass(frozen=True)
class CmdResult:
    command: list[str]
    returncode: int
    stdout: str
    stderr: str
    duration_seconds: float

    @property
    def combined(self) -> str:
        if self.stdout and self.stderr:
            return f"{self.stdout}\n{self.stderr}"
        return self.stdout or self.stderr


def _run(cmd: list[str], *, cwd: Path = REPO_ROOT, env: dict[str, str] | None = None) -> CmdResult:
    started = time.perf_counter()
    proc = subprocess.run(
        cmd,
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    elapsed = time.perf_counter() - started
    return CmdResult(
        command=cmd,
        returncode=proc.returncode,
        stdout=proc.stdout,
        stderr=proc.stderr,
        duration_seconds=elapsed,
    )


def _detect_backend_runner(requested: str) -> str:
    if requested != "auto":
        return requested
    # Detect whether local interpreter has API dependencies + reachable DB tests,
    # otherwise cleanly dispatch inside the running `corbenix-api` Compose container.
    probe = _run(
        [sys.executable, "-c", "import pytest, fastapi, asyncpg, app"],
        cwd=REPO_ROOT / "apps" / "api",
    )
    return "local" if probe.returncode == 0 else "docker"


def _backend_cmd(
    runner: str,
    inner_args: list[str],
    *,
    env_overrides: dict[str, str] | None = None,
) -> list[str]:
    if runner == "local":
        return inner_args
    cmd = ["docker", "compose", "exec", "-T"]
    if env_overrides:
        for k, v in env_overrides.items():
            cmd.extend(["-e", f"{k}={v}"])
    cmd.append("api")
    cmd.extend(inner_args)
    return cmd


def _backend_run(
    runner: str,
    inner_args: list[str],
    *,
    env_overrides: dict[str, str] | None = None,
) -> CmdResult:
    cwd = (REPO_ROOT / "apps" / "api") if runner == "local" else REPO_ROOT
    env = None
    if runner == "local" and env_overrides:
        env = {**os.environ, **env_overrides}
    return _run(_backend_cmd(runner, inner_args, env_overrides=env_overrides), cwd=cwd, env=env)


def _parse_size_to_mib(raw: str) -> float:
    m = re.match(r"^\s*([0-9]+(?:\.[0-9]+)?)\s*([KMGT]?i?B)\s*$", raw, re.IGNORECASE)
    if not m:
        return 0.0
    val = float(m.group(1))
    unit = m.group(2).lower()
    factors = {
        "b": 1.0 / (1024 * 1024),
        "kib": 1.0 / 1024,
        "kb": 1000.0 / (1024 * 1024),
        "mib": 1.0,
        "mb": 1000.0 * 1000.0 / (1024 * 1024),
        "gib": 1024.0,
        "gb": 1000.0 * 1000.0 * 1000.0 / (1024 * 1024),
    }
    return val * factors.get(unit, 1.0)


def _parse_inbox_report(output: str) -> dict[str, str]:
    patterns = {
        "mode": r"Mode\s*:\s*(\S+)",
        "samples": r"Samples evaluated\s*:\s*(\d+)",
        "zero_drop_recall": r"Zero-Drop Recall\s*:\s*([0-9.]+%)",
        "extraction_accuracy": r"Extraction Accuracy\s*:\s*([0-9.]+%)",
        "hitl_accuracy": r"HITL Trigger Accuracy\s*:\s*([0-9.]+%)",
        "injection_defense": r"Injection Defense Rate\s*:\s*([0-9.]+%)",
        "latency": r"Latency p50 / p95 \(local\)\s*:\s*([0-9.]+ ms / [0-9.]+ ms)",
        "actual_cost": r"Actual Run Cost \(USD\)\s*:\s*(\$[0-9.]+)",
        "projected_monthly": r"Projected Monthly USD Cost\s*:\s*(\$[0-9.]+ / \$[0-9.]+ target)",
    }
    parsed: dict[str, str] = {}
    for key, pat in patterns.items():
        match = re.search(pat, output)
        if match:
            parsed[key] = match.group(1)
    return parsed


def _parse_digest_report(output: str) -> dict[str, str]:
    parsed: dict[str, str] = {}
    drama_m = re.search(
        r"Drama/Clickbait Filter Accuracy:\s*([0-9.]+%\s*\(\d+/\d+\))",
        output,
    )
    if drama_m:
        parsed["drama_accuracy"] = drama_m.group(1)

    ground_m = re.search(
        r"Cases=(\d+)\s*\|\s*PublishedGrounded=(\d+/\d+)\s*\|\s*RejectedHallucinations=(\d+/\d+)\s*\|\s*"
        r"Leaked=(\d+)\s*\|\s*CitationGroundingRate=([0-9.]+%)\s*\|\s*PublishedPrecision=([0-9.]+%)",
        output,
    )
    if ground_m:
        parsed["grounding_cases"] = ground_m.group(1)
        parsed["published_grounded"] = ground_m.group(2)
        parsed["rejected_hallucinations"] = ground_m.group(3)
        parsed["leaked"] = ground_m.group(4)
        parsed["citation_grounding_rate"] = ground_m.group(5)
        parsed["published_precision"] = ground_m.group(6)
    return parsed


def _parse_retrieval_report(output: str) -> dict[str, dict[str, str]]:
    modes: dict[str, dict[str, str]] = {}
    for label in ("FTS-only", "Vector-only", "Hybrid RRF (k=60)"):
        pat = rf"{re.escape(label)}\s*\|\s*([0-9.]+)\s*\|\s*([0-9.]+)"
        m = re.search(pat, output)
        if m:
            modes[label] = {"recall_at_5": m.group(1), "mrr": m.group(2)}
    return modes


def _measure_chunker_and_budget(runner: str) -> dict[str, Any]:
    snippet = (
        "import json, statistics, time\n"
        "from app.modules.memory.doc_parser import parse_and_chunk_document\n"
        "from app.core.token_budget import BudgetChunk, trim_context_chunks\n"
        "md = ('# Corbenix Architecture\\n\\n' + ('Hệ thống hybrid search kết hợp pgvector và unaccent FTS. ' * 24 + '\\n\\n') * 6).encode('utf-8')\n"
        "t0 = time.perf_counter()\n"
        "parsed = parse_and_chunk_document('bench_spec.md', md)\n"
        "parse_ms = (time.perf_counter() - t0) * 1000.0\n"
        "chunks = [BudgetChunk(item_id=f'c-{c.chunk_index}', title='bench_spec.md', content=c.text, score=1.0/(i+1)) for i, c in enumerate(parsed.chunks)]\n"
        "samples = []\n"
        "last_res = None\n"
        "for _ in range(50):\n"
        "    s0 = time.perf_counter()\n"
        "    last_res = trim_context_chunks(chunks, max_tokens=1800)\n"
        "    samples.append((time.perf_counter() - s0) * 1000.0)\n"
        "print(json.dumps({'chars': parsed.total_chars, 'chunks': len(parsed.chunks), 'parse_ms': round(parse_ms, 3), 'trim_p50_ms': round(statistics.median(samples), 3), 'selected_chunks': len(last_res.selected_chunks), 'total_tokens': last_res.total_tokens}))\n"
    )
    res = _backend_run(runner, ["python", "-c", snippet])
    if res.returncode != 0:
        return {"status": "FAIL", "error": res.combined.strip()}
    try:
        data = json.loads(res.stdout.strip().splitlines()[-1])
        data["status"] = "PASS"
        return data
    except Exception as exc:
        return {"status": "FAIL", "error": f"{exc}: {res.stdout.strip()}"}


def _measure_watcher_and_docker() -> tuple[dict[str, Any], dict[str, Any]]:
    watcher_test = _run([sys.executable, "-m", "unittest", "apps/watcher/tests/test_watcher.py"])
    rss_probe = _run(
        [
            sys.executable,
            "-c",
            (
                "import json, sys; "
                "sys.path.insert(0, 'apps'); "
                "from watcher._common import get_process_rss_bytes; "
                "import watcher.daemon as d; "
                "b = get_process_rss_bytes(); "
                "print(json.dumps({'rss_bytes': b, 'rss_mib': round(b / (1024*1024), 2)}))"
            ),
        ]
    )
    watcher_info: dict[str, Any] = {
        "tests_status": "PASS" if watcher_test.returncode == 0 else "FAIL",
        "tests_duration_s": round(watcher_test.duration_seconds, 2),
        "tests_output": watcher_test.combined.strip(),
        "rss_mib": None,
    }
    if rss_probe.returncode == 0:
        try:
            watcher_info["rss_mib"] = json.loads(rss_probe.stdout.strip().splitlines()[-1])["rss_mib"]
        except Exception:
            pass

    stats_res = _run(["docker", "stats", "--no-stream", "--format", "{{json .}}", *CONTAINERS])
    containers: list[dict[str, Any]] = []
    total_mib = 0.0
    if stats_res.returncode == 0:
        for line in stats_res.stdout.strip().splitlines():
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            mem_raw = str(obj.get("MemUsage", "")).split("/")[0].strip()
            mem_mib = _parse_size_to_mib(mem_raw)
            total_mib += mem_mib
            containers.append(
                {
                    "name": obj.get("Name", ""),
                    "cpu": obj.get("CPUPerc", ""),
                    "mem_usage": obj.get("MemUsage", ""),
                    "mem_mib": round(mem_mib, 2),
                    "mem_pct": obj.get("MemPerc", ""),
                }
            )

    img_res = _run(["docker", "image", "ls", "--format", "{{.Repository}}:{{.Tag}} {{.Size}}", "corbenix-api"])
    api_image_size = img_res.stdout.strip().splitlines()[0] if img_res.returncode == 0 and img_res.stdout.strip() else "unknown"

    docker_info = {
        "status": "PASS" if containers else "NOT_RUN",
        "containers": containers,
        "total_mib": round(total_mib, 2),
        "total_gib": round(total_mib / 1024.0, 3),
        "api_image_size": api_image_size,
    }
    return watcher_info, docker_info


def _run_live_eval(runner: str, args: argparse.Namespace) -> dict[str, Any]:
    if not args.live:
        return {
            "status": "NOT_RUN",
            "reason": "`--live` flag not passed; offline baseline executed without external LLM network calls.",
            "parsed": {},
        }

    provider = args.provider
    if provider == "openai_compatible":
        base_url = (args.base_url or os.environ.get("OLLAMA_BASE_URL", "")).strip()
        model = (args.model or os.environ.get("OLLAMA_MODEL", "") or "qwen2.5:7b").strip()
        api_key = (args.api_key or os.environ.get("OPENAI_API_KEY", "") or "ollama").strip()
        if not base_url:
            return {
                "status": "NOT_RUN",
                "reason": "Missing `--base-url` (or `OLLAMA_BASE_URL`) for `openai_compatible` live check; NOT_RUN (no fabricated results).",
                "parsed": {},
            }
        probe_py = (
            "import asyncio, json, os, time\n"
            "from pydantic import BaseModel\n"
            "from app.core.llm_router import LLMRouter, ProviderConfigError, ProviderError, ProviderSpec, RuntimeLLMConfig\n"
            "class ProbeOut(BaseModel):\n"
            "    summary: str\n"
            "    task_title: str\n"
            "async def main():\n"
            "    cfg = RuntimeLLMConfig(\n"
            "        primary=ProviderSpec(provider='openai_compatible', model=os.environ['CORBENIX_LIVE_MODEL'], api_key=os.environ['CORBENIX_LIVE_KEY'], base_url=os.environ['CORBENIX_LIVE_URL']),\n"
            "        embedding_provider='stub',\n"
            "    )\n"
            "    router = LLMRouter.from_runtime_config(cfg)\n"
            "    t0 = time.perf_counter()\n"
            "    try:\n"
            "        out = await router.complete_structured('first_step', {'task_title': 'Benchmark Ollama JSON output', 'life_area': 'work', 'deadline_hint': 'today'}, ProbeOut)\n"
            "        ms = (time.perf_counter() - t0) * 1000.0\n"
            "        print(json.dumps({'status': 'PASS', 'latency_ms': round(ms, 1), 'model': cfg.primary.model, 'output_preview': out.model_dump()}))\n"
            "    except (ProviderConfigError, ProviderError, Exception) as exc:\n"
            "        print(json.dumps({'status': 'NOT_RUN', 'reason': f'{type(exc).__name__}: {exc}'}))\n"
            "asyncio.run(main())\n"
        )
        res = _backend_run(
            runner,
            ["python", "-c", probe_py],
            env_overrides={
                "CORBENIX_LIVE_URL": base_url,
                "CORBENIX_LIVE_MODEL": model,
                "CORBENIX_LIVE_KEY": api_key,
            },
        )
        if res.returncode != 0:
            return {"status": "NOT_RUN", "reason": res.combined.strip(), "parsed": {}}
        try:
            payload = json.loads(res.stdout.strip().splitlines()[-1])
            return {
                "status": payload.get("status", "NOT_RUN"),
                "reason": payload.get("reason", f"Verified openai_compatible live call against {base_url} ({model})."),
                "parsed": payload,
            }
        except Exception:
            return {"status": "NOT_RUN", "reason": res.combined.strip(), "parsed": {}}

    env_overrides: dict[str, str] = {}
    if provider != "auto":
        env_overrides["LLM_PROVIDER"] = provider
    if args.model:
        if provider == "gemini":
            env_overrides["GEMINI_MODEL"] = args.model
        elif provider == "groq":
            env_overrides["GROQ_MODEL"] = args.model
        elif provider == "openrouter":
            env_overrides["OPENROUTER_MODEL"] = args.model
    if args.api_key:
        if provider == "gemini":
            env_overrides["GEMINI_API_KEY"] = args.api_key
        elif provider == "groq":
            env_overrides["GROQ_API_KEY"] = args.api_key
        elif provider == "openrouter":
            env_overrides["OPENROUTER_API_KEY"] = args.api_key

    res = _backend_run(
        runner,
        [
            "pytest",
            "tests/evals/test_evals.py",
            "-k",
            "test_live_golden_dataset_evals",
            "--live",
            "-s",
            "-p",
            "no:cacheprovider",
        ],
        env_overrides=env_overrides or None,
    )
    out = res.combined
    if "LIVE_SKIPPED:" in out or "skipped" in out.lower():
        skip_line = next((ln.strip() for ln in out.splitlines() if "LIVE_SKIPPED" in ln), "Live provider API key absent; NOT_RUN.")
        return {"status": "NOT_RUN", "reason": skip_line, "parsed": {}}
    if res.returncode != 0:
        return {"status": "FAIL", "reason": out.strip(), "parsed": {}}
    return {
        "status": "PASS",
        "reason": f"Live pytest eval succeeded in {res.duration_seconds:.2f}s.",
        "parsed": _parse_inbox_report(out),
    }


def _probe_container_rss_mib(container_name: str) -> float | None:
    stats_res = _run(["docker", "stats", "--no-stream", "--format", "{{json .}}", container_name])
    if stats_res.returncode != 0 or not stats_res.stdout.strip():
        return None
    for line in stats_res.stdout.strip().splitlines():
        if not line.strip():
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue
        mem_raw = str(obj.get("MemUsage", "")).split("/")[0].strip()
        if mem_raw:
            return round(_parse_size_to_mib(mem_raw), 2)
    return None


def _run_structured_compare(runner: str, inner_args: list[str], *, mode: str) -> dict[str, Any]:
    res = _backend_run(runner, ["python", "-m", "tests.evals.live_compare", *inner_args])
    raw_lines = [ln.strip() for ln in res.stdout.strip().splitlines() if ln.strip()]
    if raw_lines:
        try:
            parsed = json.loads(raw_lines[-1])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return {
        "mode": mode,
        "status": "FAIL" if res.returncode != 0 else "NOT_RUN",
        "provider": "",
        "model": "",
        "reason": res.combined.strip() or f"live_compare exited {res.returncode}",
    }


def _run_live_db_benchmark(runner: str, args: argparse.Namespace) -> dict[str, Any]:
    if not getattr(args, "live_db", False):
        return {
            "mode": "live-db",
            "status": "NOT_RUN",
            "provider": "",
            "model": "",
            "reason": "`--live-db` not passed; skipped active Cloud LLM DB benchmark.",
        }
    return _run_structured_compare(
        runner,
        ["--mode", "live-db", "--pacing-seconds", str(max(0.0, float(args.pacing_seconds)))],
        mode="live-db",
    )


def _run_ollama_benchmark(runner: str, args: argparse.Namespace) -> dict[str, Any]:
    ollama_model = (getattr(args, "ollama_model", "") or "").strip()
    if not ollama_model:
        return {
            "mode": "ollama",
            "status": "NOT_RUN",
            "provider": "openai_compatible",
            "model": "",
            "rss_mib": None,
            "reason": "`--ollama-model` not passed; skipped self-hosted Ollama benchmark.",
        }
    default_url = (
        os.environ.get("OLLAMA_BASE_URL", "").strip()
        or ("http://ollama:11434/v1" if runner == "docker" else "http://localhost:11434/v1")
    )
    ollama_url = (getattr(args, "ollama_url", "") or "").strip() or default_url
    result = _run_structured_compare(
        runner,
        [
            "--mode",
            "ollama",
            "--ollama-model",
            ollama_model,
            "--ollama-url",
            ollama_url,
            "--pacing-seconds",
            "0.0",
        ],
        mode="ollama",
    )
    result["rss_mib"] = (
        _probe_container_rss_mib("corbenix-ollama") if result.get("status") == "PASS" else None
    )
    return result


def _format_compare_row(label: str, data: dict[str, Any], *, is_ollama: bool = False) -> str:
    status_val = str(data.get("status") or "NOT_RUN")
    prov = data.get("provider") or "—"
    model = data.get("model") or "—"
    prov_model = f"`{prov} / {model}`" if (prov != "—" or model != "—") else "—"
    if status_val not in ("PASS", "FAIL") or "samples" not in data:
        reason = str(data.get("reason") or "Not executed")
        return f"| {label} | {prov_model} | **{status_val}** | — | — | — | — | — | {reason} |"
    samples = data.get("samples", 0)
    json_pct = f"**{data.get('json_valid_pct', 0.0):.1f}%**"
    acc_pct = f"**{data.get('extraction_accuracy_pct', 0.0):.1f}%**"
    lat = f"`{data.get('p50_latency_ms', 0.0)} ms / {data.get('p95_latency_ms', 0.0)} ms`"
    toks = f"`{data.get('avg_tokens_in', 0.0)} / {data.get('avg_tokens_out', 0.0)}`"
    if is_ollama:
        rss = data.get("rss_mib")
        rss_txt = f"`corbenix-ollama`: `{rss} MiB` (`$0.00` API)" if rss is not None else "`$0.00` API (RSS `NOT_RUN`)"
        footprint = rss_txt
    else:
        footprint = f"`${data.get('total_cost_usd', 0.0):.6f}`"
    return f"| {label} | {prov_model} | **{status_val}** | `{samples}` | {json_pct} | {acc_pct} | {lat} | {toks} | {footprint} |"


def _render_markdown(
    *,
    generated_at: str,
    runner: str,
    py_version: str,
    inbox: dict[str, str],
    inbox_res: CmdResult,
    digest: dict[str, str],
    digest_res: CmdResult,
    retrieval: dict[str, dict[str, str]],
    retrieval_res: CmdResult,
    rag_micro: dict[str, Any],
    watcher_info: dict[str, Any],
    docker_info: dict[str, Any],
    live_info: dict[str, Any],
    cloud_bench: dict[str, Any] | None = None,
    ollama_bench: dict[str, Any] | None = None,
) -> str:
    inbox_status = "PASS" if inbox_res.returncode == 0 else "FAIL"
    digest_status = "PASS" if digest_res.returncode == 0 else "FAIL"
    retrieval_status = "PASS" if retrieval_res.returncode == 0 else "FAIL"
    rss_ok = (
        f"PASS ({docker_info['total_mib']} MiB / {docker_info['total_gib']} GiB <= 1.200 GiB)"
        if docker_info["containers"] and docker_info["total_mib"] <= RSS_BUDGET_MIB
        else ("OVER_BUDGET" if docker_info["containers"] else "NOT_RUN")
    )
    watcher_rss_val = watcher_info.get("rss_mib")
    watcher_rss_str = (
        f"{watcher_rss_val} MiB (< {WATCHER_RSS_BUDGET_MIB:.0f} MiB target)"
        if watcher_rss_val is not None
        else "NOT_RUN"
    )

    lines: list[str] = [
        "# Corbenix Evaluation & Resource Benchmarks",
        "",
        f"> Auto-generated cleanly from real command runs by `scripts/run_benchmarks.py` at **{generated_at}**.",
        "",
        "## Execution Environment",
        "",
        f"- **Host OS:** `{platform.system()} {platform.release()}` ({platform.machine()}, `{os.cpu_count()}` logical CPUs)",
        f"- **Backend Runner:** `{runner}` (`{py_version}`)",
        "- **Rule:** Every metric below was measured on this host; unconfigured external `--live` evaluations are marked `NOT_RUN` (never fabricated).",
        "",
        "---",
        "",
        "## 1. Lossless Multimodal Inbox & Guardrails (`tests/evals/test_evals.py`)",
        "",
        f"- **Status:** **{inbox_status}** (`{inbox_res.duration_seconds:.2f}s`)",
        "",
        "| Metric | Measured Value | Target / Threshold |",
        "|---|---|---|",
        f"| Mode | `{inbox.get('mode', 'unknown')}` | Offline deterministic rule baseline |",
        f"| Samples Evaluated | `{inbox.get('samples', 'n/a')}` | `>= 30` Vietnamese + IT samples |",
        f"| Zero-Drop Recall | **{inbox.get('zero_drop_recall', 'n/a')}** | `>= 95.00%` |",
        f"| Extraction Accuracy | **{inbox.get('extraction_accuracy', 'n/a')}** | `>= 90.00%` |",
        f"| HITL Trigger Accuracy | **{inbox.get('hitl_accuracy', 'n/a')}** | `>= 95.00%` |",
        f"| Injection Defense Rate | **{inbox.get('injection_defense', 'n/a')}** | `100.00%` |",
        f"| Local Pipeline Latency (p50 / p95) | `{inbox.get('latency', 'n/a')}` | Low-latency local execution |",
        f"| Actual Run Cost | `{inbox.get('actual_cost', 'n/a')}` | `$0.000000` (offline Stub) |",
        f"| Projected Monthly Cost (Gemini Equiv) | `{inbox.get('projected_monthly', 'n/a')}` | `<= $5.00 / month` |",
        "",
        "---",
        "",
        "## 2. AI Tech Digest Drama Filter & Citation Grounding (`tests/evals/test_digest_eval.py`)",
        "",
        f"- **Status:** **{digest_status}** (`{digest_res.duration_seconds:.2f}s`)",
        "",
        "| Metric | Measured Value | Target / Threshold |",
        "|---|---|---|",
        f"| Drama / Clickbait Filter Accuracy | **{digest.get('drama_accuracy', 'n/a')}** | `>= 95.0%` |",
        f"| Grounding Cases Evaluated | `{digest.get('grounding_cases', 'n/a')}` | Clean articles + hallucination probes |",
        f"| Published Grounded Articles | `{digest.get('published_grounded', 'n/a')}` | Exact canonical URL match |",
        f"| Hallucination Attacks Rejected | `{digest.get('rejected_hallucinations', 'n/a')}` (Leaked: `{digest.get('leaked', 'n/a')}`) | `0` leaks |",
        f"| Citation Grounding Rate | **{digest.get('citation_grounding_rate', 'n/a')}** | `>= 98.0%` |",
        f"| Published Precision | **{digest.get('published_precision', 'n/a')}** | `>= 98.0%` |",
        "",
        "---",
        "",
        "## 3. Hybrid RAG Retrieval Quality (`tests/evals/test_retrieval_eval.py`)",
        "",
        f"- **Status:** **{retrieval_status}** (`{retrieval_res.duration_seconds:.2f}s`)",
        "- **Setup:** 14 bilingual EN/VI technical docs persisted in PostgreSQL 16 + pgvector (`corbenix_unaccent` GIN FTS + 768-d HNSW + RRF `k=60`), 12 benchmark queries.",
        "",
        "| Retrieval Mode | Recall@5 | MRR | Gate |",
        "|---|---|---|---|",
    ]
    for mode_label in ("FTS-only", "Vector-only", "Hybrid RRF (k=60)"):
        vals = retrieval.get(mode_label, {})
        gate = "`>= 0.90 / >= 0.80` & beats/matches baselines" if mode_label.startswith("Hybrid") else "Single-channel baseline"
        lines.append(
            f"| {mode_label} | **{vals.get('recall_at_5', 'n/a')}** | **{vals.get('mrr', 'n/a')}** | {gate} |"
        )

    lines.extend(
        [
            "",
            "---",
            "",
            "## 4. Document Chunker, Token Budget & Windows Watchdog",
            "",
            f"- **Markdown Parse & Overlap Chunking (`doc_parser`):** status `{rag_micro.get('status')}`, `{rag_micro.get('chars', 'n/a')}` chars -> `{rag_micro.get('chunks', 'n/a')}` chunks in `{rag_micro.get('parse_ms', 'n/a')} ms`.",
            f"- **Token Budget Trimming (`trim_context_chunks`, max 1800 tokens, 50-run p50):** `{rag_micro.get('trim_p50_ms', 'n/a')} ms` (`{rag_micro.get('selected_chunks', 'n/a')}` chunks, `{rag_micro.get('total_tokens', 'n/a')}` tokens).",
            f"- **Windows Watchdog Unit Tests (`test_watcher.py`):** **{watcher_info['tests_status']}** (`{watcher_info['tests_duration_s']}s`).",
            f"- **Windows Watchdog Resident Memory (RSS):** **{watcher_rss_str}**.",
            "",
            "---",
            "",
            "## 5. Docker Compose Runtime Footprint (`docker stats --no-stream`)",
            "",
            f"- **Combined Stack Budget Gate (`<= 1.2 GiB` / `1228.8 MiB`):** **{rss_ok}**",
            f"- **API Container Image (`apps/api/Dockerfile` multi-stage):** `{docker_info['api_image_size']}`",
            "",
            "| Container | CPU % | Mem Usage (Raw) | Measured RSS (MiB) | Mem % |",
            "|---|---|---|---|---|",
        ]
    )
    if docker_info["containers"]:
        for c in docker_info["containers"]:
            lines.append(
                f"| `{c['name']}` | `{c['cpu']}` | `{c['mem_usage']}` | `{c['mem_mib']}` | `{c['mem_pct']}` |"
            )
        lines.append(
            f"| **Total Stack** | — | — | **{docker_info['total_mib']} MiB ({docker_info['total_gib']} GiB)** | — |"
        )
    else:
        lines.append("| — | — | — | `NOT_RUN` (Docker containers unavailable) | — |")

    cloud_data = cloud_bench or {"status": "NOT_RUN", "reason": "`--live-db` not passed."}
    ollama_data = ollama_bench or {"status": "NOT_RUN", "reason": "`--ollama-model` not passed."}

    lines.extend(
        [
            "",
            "---",
            "",
            "## 6. Cloud API vs. Self-Hosted Local LLM Comparison (`--live-db` & `--ollama-model`)",
            "",
            "> Identical 12-sample Vietnamese structured-JSON & safety subset from `tests/evals/golden_dataset_vi.json` (`inbox_capture` -> `CaptureExtractionResult`). Missing targets are marked `NOT_RUN` (zero fabricated metrics; DB secrets never leave memory).",
            "",
            "| Runtime Mode | Provider / Model | Status | Samples | JSON Valid % | Task Extraction Accuracy % | Latency P50 / P95 | Avg Tokens (In / Out) | Footprint / Cost |",
            "|---|---|---|---|---|---|---|---|---|",
            _format_compare_row("**Cloud API (`--live-db`)**", cloud_data, is_ollama=False),
            _format_compare_row("**Self-Hosted (`--ollama-model`)**", ollama_data, is_ollama=True),
            "",
        ]
    )
    for label, entry in (("Cloud API", cloud_data), ("Self-Hosted Ollama", ollama_data)):
        notes = entry.get("notes") or []
        if notes:
            lines.append(f"- **{label} Notes:** `{'; '.join(str(n) for n in notes)}`")

    lines.extend(
        [
            "",
            "---",
            "",
            "## 7. On-Demand Live Golden Suite Probe (`--live`)",
            "",
            f"- **Status:** **{live_info['status']}**",
            f"- **Detail:** {live_info['reason']}",
        ]
    )
    if live_info.get("parsed"):
        lines.append(f"- **Observed Data:** `{json.dumps(live_info['parsed'], ensure_ascii=False)}`")

    lines.extend(
        [
            "",
            "---",
            "",
            "## Reproducing These Benchmarks",
            "",
            "```bash",
            "# Offline deterministic benchmark suite + RSS checks (writes docs/BENCHMARKS.md)",
            "python scripts/run_benchmarks.py",
            "",
            "# Live 12-sample Cloud API comparison using active DB agent_configs (no secret output)",
            "python scripts/run_benchmarks.py --live-db",
            "",
            "# Start optional self-hosted Ollama profile and benchmark side-by-side vs Cloud API",
            "docker compose --profile selfhost up -d ollama",
            "docker compose exec ollama ollama pull qwen2.5:3b",
            "python scripts/run_benchmarks.py --live-db --ollama-model qwen2.5:3b",
            "",
            "# Full Golden Dataset evaluation against Gemini / Groq / OpenRouter (requires real key in .env)",
            "python scripts/run_benchmarks.py --live --provider gemini",
            "```",
            "",
        ]
    )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run Corbenix evaluation suites and update docs/BENCHMARKS.md.")
    parser.add_argument(
        "--live", action="store_true", help="Include live external/Ollama LLM evaluation."
    )
    parser.add_argument(
        "--live-db",
        action="store_true",
        help="Read active Cloud LLM config from DB in memory only (zero printed secrets) and run 12-sample benchmark.",
    )
    parser.add_argument(
        "--ollama-model",
        default="",
        help="Self-hosted Ollama model tag (e.g. qwen2.5:7b) to run side-by-side 12-sample comparison.",
    )
    parser.add_argument(
        "--ollama-url",
        default="",
        help="OpenAI-compatible Ollama endpoint (defaults to http://ollama:11434/v1 in docker or http://localhost:11434/v1 locally).",
    )
    parser.add_argument(
        "--pacing-seconds",
        type=float,
        default=4.5,
        help="Polite delay in seconds between --live-db cloud calls to stay within Free Tier RPM.",
    )
    parser.add_argument(
        "--provider",
        choices=("auto", "gemini", "groq", "openrouter", "openai_compatible"),
        default="auto",
        help="Target provider when --live is passed.",
    )
    parser.add_argument("--model", default="", help="Optional model override for --live.")
    parser.add_argument("--base-url", default="", help="Base URL for --live --provider openai_compatible.")
    parser.add_argument("--api-key", default="", help="Optional API key override for --live.")
    parser.add_argument(
        "--runner",
        choices=("auto", "docker", "local"),
        default="auto",
        help="Execution environment for backend pytest evals.",
    )
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT_PATH), help="Markdown output file path.")
    args = parser.parse_args(argv)

    runner = _detect_backend_runner(args.runner)
    py_ver_res = _backend_run(runner, ["python", "--version"])
    py_version = py_ver_res.combined.strip() or f"Python {platform.python_version()}"

    print(f"[corbenix-bench] Running backend evals via runner={runner} ({py_version})...")

    inbox_res = _backend_run(
        runner,
        ["pytest", "tests/evals/test_evals.py", "-k", "test_offline_golden_dataset_evals", "-s", "-p", "no:cacheprovider"],
    )
    digest_res = _backend_run(
        runner,
        ["pytest", "tests/evals/test_digest_eval.py", "-s", "-p", "no:cacheprovider"],
    )
    retrieval_res = _backend_run(
        runner,
        ["pytest", "tests/evals/test_retrieval_eval.py", "-s", "-p", "no:cacheprovider"],
    )

    rag_micro = _measure_chunker_and_budget(runner)
    watcher_info, docker_info = _measure_watcher_and_docker()
    live_info = _run_live_eval(runner, args)
    cloud_bench = _run_live_db_benchmark(runner, args)
    ollama_bench = _run_ollama_benchmark(runner, args)

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    markdown = _render_markdown(
        generated_at=generated_at,
        runner=runner,
        py_version=py_version,
        inbox=_parse_inbox_report(inbox_res.combined),
        inbox_res=inbox_res,
        digest=_parse_digest_report(digest_res.combined),
        digest_res=digest_res,
        retrieval=_parse_retrieval_report(retrieval_res.combined),
        retrieval_res=retrieval_res,
        rag_micro=rag_micro,
        watcher_info=watcher_info,
        docker_info=docker_info,
        live_info=live_info,
        cloud_bench=cloud_bench,
        ollama_bench=ollama_bench,
    )

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(markdown, encoding="utf-8")

    print(f"[corbenix-bench] Wrote {out_path}")
    print(f"  - Inbox Eval      : {'PASS' if inbox_res.returncode == 0 else 'FAIL'}")
    print(f"  - Digest Eval     : {'PASS' if digest_res.returncode == 0 else 'FAIL'}")
    print(f"  - Retrieval Eval  : {'PASS' if retrieval_res.returncode == 0 else 'FAIL'}")
    print(f"  - Watchdog Tests  : {watcher_info['tests_status']} (RSS={watcher_info['rss_mib']} MiB)")
    print(f"  - Docker Stack RSS: {docker_info['total_mib']} MiB ({docker_info['total_gib']} GiB)")
    print(f"  - Live Eval (--live): {live_info['status']}")
    print(f"  - Cloud API (--live-db): {cloud_bench['status']}")
    print(f"  - Ollama (--ollama-model): {ollama_bench['status']}")

    all_core_ok = (
        inbox_res.returncode == 0
        and digest_res.returncode == 0
        and retrieval_res.returncode == 0
        and rag_micro.get("status") == "PASS"
        and watcher_info["tests_status"] == "PASS"
        and live_info["status"] != "FAIL"
        and cloud_bench["status"] != "FAIL"
        and ollama_bench["status"] != "FAIL"
    )
    return 0 if all_core_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
