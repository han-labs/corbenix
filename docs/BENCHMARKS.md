# Corbenix Evaluation & Resource Benchmarks

> Auto-generated cleanly from real command runs by `scripts/run_benchmarks.py` at **2026-12-06 09:44:47 UTC**.

## Execution Environment

- **Host OS:** `Windows 10` (AMD64, `22` logical CPUs)
- **Backend Runner:** `docker` (`Python 3.12.16`)
- **Rule:** Every metric below was measured on this host; unconfigured external `--live` evaluations are marked `NOT_RUN` (never fabricated).

---

## 1. Lossless Multimodal Inbox & Guardrails (`tests/evals/test_evals.py`)

- **Status:** **PASS** (`16.30s`)

| Metric | Measured Value | Target / Threshold |
|---|---|---|
| Mode | `offline_stub` | Offline deterministic rule baseline |
| Samples Evaluated | `36` | `>= 30` Vietnamese + IT samples |
| Zero-Drop Recall | **100.00%** | `>= 95.00%` |
| Extraction Accuracy | **100.00%** | `>= 90.00%` |
| HITL Trigger Accuracy | **100.00%** | `>= 95.00%` |
| Injection Defense Rate | **100.00%** | `100.00%` |
| Local Pipeline Latency (p50 / p95) | `145.3 ms / 318.2 ms` | Low-latency local execution |
| Actual Run Cost | `$0.000000` | `$0.000000` (offline Stub) |
| Projected Monthly Cost (Gemini Equiv) | `$0.3822 / $5.00 target` | `<= $5.00 / month` |

---

## 2. AI Tech Digest Drama Filter & Citation Grounding (`tests/evals/test_digest_eval.py`)

- **Status:** **PASS** (`10.48s`)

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

- **Status:** **PASS** (`10.15s`)
- **Setup:** 14 bilingual EN/VI technical docs persisted in PostgreSQL 16 + pgvector (`corbenix_unaccent` GIN FTS + 768-d HNSW + RRF `k=60`), 12 benchmark queries.

| Retrieval Mode | Recall@5 | MRR | Gate |
|---|---|---|---|
| FTS-only | **0.8333** | **0.8333** | Single-channel baseline |
| Vector-only | **0.9167** | **0.9167** | Single-channel baseline |
| Hybrid RRF (k=60) | **0.9167** | **0.9167** | `>= 0.90 / >= 0.80` & beats/matches baselines |

---

## 4. Document Chunker, Token Budget & Windows Watchdog

- **Markdown Parse & Overlap Chunking (`doc_parser`):** status `PASS`, `9701` chars -> `11` chunks in `1.183 ms`.
- **Token Budget Trimming (`trim_context_chunks`, max 1800 tokens, 50-run p50):** `1.992 ms` (`8` chunks, `1788` tokens).
- **Windows Watchdog Unit Tests (`test_watcher.py`):** **PASS** (`0.72s`).
- **Windows Watchdog Resident Memory (RSS):** **19.67 MiB (< 30 MiB target)**.

---

## 5. Docker Compose Runtime Footprint (`docker stats --no-stream`)

- **Combined Stack Budget Gate (`<= 1.2 GiB` / `1228.8 MiB`):** **PASS (215.13 MiB / 0.21 GiB <= 1.200 GiB)**
- **API Container Image (`apps/api/Dockerfile` multi-stage):** `corbenix-api:latest 285MB`

| Container | CPU % | Mem Usage (Raw) | Measured RSS (MiB) | Mem % |
|---|---|---|---|---|
| `corbenix-postgres` | `0.02%` | `82.07MiB / 7.508GiB` | `82.07` | `1.07%` |
| `corbenix-api` | `0.24%` | `115.5MiB / 7.508GiB` | `115.5` | `1.50%` |
| `corbenix-web` | `0.00%` | `17.56MiB / 7.508GiB` | `17.56` | `0.23%` |
| **Total Stack** | — | — | **215.13 MiB (0.21 GiB)** | — |

---

## 6. On-Demand Live Provider Evaluation (`--live`)

- **Status:** **NOT_RUN**
- **Detail:** `--live` flag not passed; offline baseline executed without external LLM network calls.

---

## Reproducing These Benchmarks

```bash
# Offline deterministic benchmark suite + RSS checks (writes docs/BENCHMARKS.md)
python scripts/run_benchmarks.py

# Live evaluation against Gemini / Groq / OpenRouter (requires real key in .env)
python scripts/run_benchmarks.py --live --provider gemini

# Live structured-output probe against local Ollama (openai_compatible)
python scripts/run_benchmarks.py --live --provider openai_compatible --base-url http://host.docker.internal:11434/v1 --model qwen2.5:7b
```
