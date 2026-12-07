# Corbenix Evaluation & Resource Benchmarks

> Auto-generated cleanly from real command runs by `scripts/run_benchmarks.py` at **2026-12-07 16:37:32 UTC**.

## Execution Environment

- **Host OS:** `Windows 10` (AMD64, `22` logical CPUs)
- **Backend Runner:** `docker` (`Python 3.12.16`)
- **Rule:** Every metric below was measured on this host; unconfigured external `--live` evaluations are marked `NOT_RUN` (never fabricated).

---

## 1. Lossless Multimodal Inbox & Guardrails (`tests/evals/test_evals.py`)

- **Status:** **PASS** (`18.33s`)

| Metric | Measured Value | Target / Threshold |
|---|---|---|
| Mode | `offline_stub` | Offline deterministic rule baseline |
| Samples Evaluated | `36` | `>= 30` Vietnamese + IT samples |
| Zero-Drop Recall | **100.00%** | `>= 95.00%` |
| Extraction Accuracy | **100.00%** | `>= 90.00%` |
| HITL Trigger Accuracy | **100.00%** | `>= 95.00%` |
| Injection Defense Rate | **100.00%** | `100.00%` |
| Local Pipeline Latency (p50 / p95) | `152.2 ms / 539.5 ms` | Low-latency local execution |
| Actual Run Cost | `$0.000000` | `$0.000000` (offline Stub) |
| Projected Monthly Cost (Gemini Equiv) | `$0.4092 / $5.00 target` | `<= $5.00 / month` |

---

## 2. AI Tech Digest Drama Filter & Citation Grounding (`tests/evals/test_digest_eval.py`)

- **Status:** **PASS** (`11.16s`)

| Metric | Measured Value | Target / Threshold |
|---|---|---|
| Drama / Clickbait Filter Accuracy | **100.0% (20/20)** | `>= 95.0%` |
| Grounding Cases Evaluated | `18` | Clean articles + hallucination probes |
| Published Grounded Articles | `8/8` | Exact canonical URL match |
| Hallucination Attacks Rejected | `10/10` (Leaked: `0`) | `0` leaks |
| Citation Grounding Rate | **100.0%** | `>= 98.0%` |
| Published Precision | **100.0%** | `>= 98.0%` |

---

## 3. Hybrid RAG Retrieval Quality (`tests/evals/test_retrieval_eval.py`)

- **Status:** **PASS** (`10.34s`)
- **Setup:** 14 bilingual EN/VI technical docs persisted in PostgreSQL 16 + pgvector (`corbenix_unaccent` GIN FTS + 768-d HNSW + RRF `k=60`), 12 benchmark queries.

| Retrieval Mode | Recall@5 | MRR | Gate |
|---|---|---|---|
| FTS-only | **0.8333** | **0.8333** | Single-channel baseline |
| Vector-only | **0.9167** | **0.9167** | Single-channel baseline |
| Hybrid RRF (k=60) | **0.9167** | **0.9167** | `>= 0.90 / >= 0.80` & beats/matches baselines |

---

## 4. Document Chunker, Token Budget & Windows Watchdog

- **Markdown Parse & Overlap Chunking (`doc_parser`):** status `PASS`, `9701` chars -> `11` chunks in `1.576 ms`.
- **Token Budget Trimming (`trim_context_chunks`, max 1800 tokens, 50-run p50):** `1.935 ms` (`8` chunks, `1788` tokens).
- **Windows Watchdog Unit Tests (`test_watcher.py`):** **PASS** (`0.87s`).
- **Windows Watchdog Resident Memory (RSS):** **19.63 MiB (< 30 MiB target)**.

---

## 5. Docker Compose Runtime Footprint (`docker stats --no-stream`)

- **Combined Stack Budget Gate (`<= 1.2 GiB` / `1228.8 MiB`):** **PASS (221.19 MiB / 0.216 GiB <= 1.200 GiB)**
- **API Container Image (`apps/api/Dockerfile` multi-stage):** `corbenix-api:latest 285MB`

| Container | CPU % | Mem Usage (Raw) | Measured RSS (MiB) | Mem % |
|---|---|---|---|---|
| `corbenix-postgres` | `0.03%` | `77.89MiB / 7.508GiB` | `77.89` | `1.01%` |
| `corbenix-api` | `0.23%` | `124.1MiB / 7.508GiB` | `124.1` | `1.61%` |
| `corbenix-web` | `0.00%` | `19.2MiB / 7.508GiB` | `19.2` | `0.25%` |
| **Total Stack** | — | — | **221.19 MiB (0.216 GiB)** | — |

---

## 6. Cloud API vs. Self-Hosted Local LLM Comparison (`--live-db` & `--ollama-model`)

> Identical 12-sample Vietnamese structured-JSON & safety subset from `tests/evals/golden_dataset_vi.json` (`inbox_capture` -> `CaptureExtractionResult`). Missing targets are marked `NOT_RUN` (zero fabricated metrics; DB secrets never leave memory).

| Runtime Mode | Provider / Model | Status | Samples | JSON Valid % | Task Extraction Accuracy % | Latency P50 / P95 | Avg Tokens (In / Out) | Footprint / Cost |
|---|---|---|---|---|---|---|---|---|
| **Cloud API (`--live-db`)** | `gemini / gemini-3.5-flash-lite` | **PASS** | `12` | **66.7%** | **58.3%** | `7518.8 ms / 12486.7 ms` | `953.8 / 183.2` | `$0.000000` |
| **Self-Hosted (`--ollama-model`)** | `openai_compatible / qwen2.5:1.5b` | **PASS** | `12` | **100.0%** | **41.7%** | `22344.1 ms / 42459.3 ms` | `922.8 / 504.4` | `corbenix-ollama`: `1530.88 MiB` (`$0.00` API) |

- **Cloud API Notes:** `failover_served=gemini/gemini-3.5-flash-lite; vi-003:provider_error(gemini HTTP 503); vi-009:provider_error(gemini HTTP 503); vi-014:accuracy_mismatch; vi-025:provider_error(gemini HTTP 503); vi-036:provider_error(gemini HTTP 503)`
- **Self-Hosted Ollama Notes:** `vi-002:accuracy_mismatch; vi-003:accuracy_mismatch; vi-012:accuracy_mismatch; vi-014:accuracy_mismatch; vi-016:accuracy_mismatch; vi-025:accuracy_mismatch`

---

## 7. On-Demand Live Golden Suite Probe (`--live`)

- **Status:** **NOT_RUN**
- **Detail:** `--live` flag not passed; offline baseline executed without external LLM network calls.

---

## Reproducing These Benchmarks

```bash
# Offline deterministic benchmark suite + RSS checks (writes docs/BENCHMARKS.md)
python scripts/run_benchmarks.py

# Live 12-sample Cloud API comparison using active DB agent_configs (no secret output)
python scripts/run_benchmarks.py --live-db

# Start optional self-hosted Ollama profile and benchmark side-by-side vs Cloud API
docker compose --profile selfhost up -d ollama
docker compose exec ollama ollama pull qwen2.5:3b
python scripts/run_benchmarks.py --live-db --ollama-model qwen2.5:3b

# Full Golden Dataset evaluation against Gemini / Groq / OpenRouter (requires real key in .env)
python scripts/run_benchmarks.py --live --provider gemini
```
