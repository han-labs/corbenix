<div align="center">

<img src="apps/web/public/corbenix-castle-mark.png" alt="Corbenix logo" width="84" />

# Corbenix — Personal Work Sanctuary

Self-hosted multi-agent AI workspace, hybrid RAG knowledge base, and local coding-agent monitor

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![LangGraph](https://img.shields.io/badge/LangGraph-Stateful_Agents-1C3C3C)](https://langchain-ai.github.io/langgraph/)
[![PostgreSQL 16 + pgvector](https://img.shields.io/badge/PostgreSQL_16-pgvector-4169E1?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![React 19 + TypeScript](https://img.shields.io/badge/React_19-TypeScript-61DAFB?logo=react&logoColor=111)](https://react.dev/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Ollama](https://img.shields.io/badge/LLM-Cloud_%2B_Ollama-334633)](https://ollama.com/)
[![MCP](https://img.shields.io/badge/MCP-Bidirectional-586D3A)](https://modelcontextprotocol.io/)
[![CI](https://github.com/han-labs/corbenix/actions/workflows/ci.yml/badge.svg)](https://github.com/han-labs/corbenix/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-C9A25B.svg)](LICENSE)

[Overview](#overview) · [System architecture](#system-architecture) · [Interface showcase](#interface-showcase) · [Benchmarks](#evaluation-and-resource-benchmarks) · [Quickstart](#quickstart)

</div>

<p align="center">
  <img src="docs/screenshots/login-en.png" alt="Corbenix login screen" width="96%" />
</p>

---

## Overview

**Corbenix** is a self-hosted personal AI workspace that combines task management, document Q&A, curated AI tech news, and local coding-agent monitoring in one clean interface. It keeps operational data deterministic in PostgreSQL while bounding LLM reasoning inside stateful LangGraph workflows and human approval gates.

What you can do with Corbenix:
- **Plan and organize work:** manage daily priorities on a four-column Kanban board with archive and trash lifecycles, plus quick Vietnamese and English interface switching.
- **Chat with Liod:** talk to a multi-thread AI agent that can inspect your board, search saved documents, manage tasks safely through human approvals, and remember preferences across conversations.
- **Capture anything without loss:** send text, voice notes, images, or Telegram messages and let the intake workflow extract structured tasks and references while preserving every original input.
- **Search and question documents:** upload PDF, Markdown, or text files and ask grounded questions backed by hybrid vector and keyword search.
- **Follow verified AI news:** read a daily tech digest curated by a Maker–Critic pipeline that filters out clickbait and checks source citations.
- **Monitor local coding agents:** track real-time Codex and Antigravity sessions, receive concise Telegram notifications, and connect external tools through MCP.
- **Route cloud or local models:** configure primary and backup cloud providers (Gemini, OpenRouter, Groq) or switch to a self-hosted Ollama model with full telemetry and cost tracking.

---

## System architecture

<p align="center">
  <img src="docs/architecture/corbenix-system-architecture.png" alt="Corbenix system architecture" width="100%" />
</p>

---

## Interface showcase

All screenshots below are captured live from the running Docker stack in English (`EN`) mode.

### Personal Kanban board and Liod AI agent
| Four-column Kanban board | Liod multi-thread AI agent |
|---|---|
| <img src="docs/screenshots/board-en.png" alt="Corbenix Kanban board" width="100%" /> | <img src="docs/screenshots/liod-en.png" alt="Liod multi-thread AI agent" width="100%" /> |

### Balanced observability and real-time Agent Station
| Monitor and AI surfaces | Agent Station for Codex and Antigravity |
|---|---|
| <img src="docs/screenshots/monitor-en.png" alt="Corbenix monitor view" width="100%" /> | <img src="docs/screenshots/agent-station-en.png" alt="Corbenix Agent Station view" width="100%" /> |

---

## Evaluation and resource benchmarks

All metrics below are measured directly on local runs via `scripts/run_benchmarks.py` and recorded in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

### Core quality, retrieval, and footprint
| Benchmark suite | Measured result | Target gate | Status |
|---|---|---|---|
| **Lossless inbox and guardrails** (`36` VN/IT samples, offline baseline) | `100.0%` zero-drop recall, `100.0%` HITL and injection defense, `152.2 ms` p50 | `>= 95%` recall, `100%` defense | **PASS** |
| **AI tech digest Maker–Critic** (`20` drama + `18` grounding cases) | `100.0%` drama filter (`20/20`), `100.0%` citation grounding (`0` leaks) | `>= 95%` drama, `>= 98%` grounding | **PASS** |
| **Hybrid RAG retrieval** (`14` EN/VI docs, `12` queries, PostgreSQL + `pgvector`) | **Hybrid RRF (`k=60`): `0.9167` Recall@5 / `0.9167` MRR** *(vs. FTS-only `0.8333`)* | `>= 0.90` Recall@5, `>= 0.80` MRR | **PASS** |
| **Document chunker and token budget** (`9,701` chars -> `11` chunks) | Parse `1.58 ms`, `trim_context_chunks` (`1,800` tokens) `1.94 ms` p50 | Sub-10 ms local overhead | **PASS** |
| **Docker Compose stack footprint** (`postgres + api + web`) | **`221.19 MiB` (`0.216 GiB`) total RSS**, multi-stage API image **`285 MB`** | `<= 1.20 GiB` stack budget | **PASS** |
| **Local Windows watcher** (`apps/watcher`, Python stdlib only) | **`19.63 MiB` RSS**, `7/7` cross-platform unit tests (Windows + Linux CI) | `< 30 MiB` RSS | **PASS** |

### Live cloud API vs. self-hosted local LLM
Measured on the same 12-sample Vietnamese structured-JSON and safety subset (`inbox_capture` -> Pydantic `CaptureExtractionResult`):

| Runtime mode | Provider / model | JSON valid % | Task extraction accuracy % | Latency p50 / p95 | Avg tokens (in / out) | Runtime footprint / cost |
|---|---|---|---|---|---|---|
| **Cloud API (`--live-db`)** | `gemini / gemini-3.5-flash-lite` *(live failover from 503)* | **66.7%** *(8/8 served valid, 4 transient 503s)* | **58.3%** *(87.5% on served calls)* | `7,518.8 ms / 12,486.7 ms` | `953.8 / 183.2` | `$0.00` (free tier) |
| **Self-hosted (`--ollama-model`)** | `openai_compatible / qwen2.5:1.5b` (Docker CPU) | **100.0%** *(12/12, zero network errors)* | **41.7%** *(5/12)* | `22,344.1 ms / 42,459.3 ms` | `922.8 / 504.4` | `corbenix-ollama`: `1,530.88 MiB` (`$0.00` API) |

> On CPU-only hardware, a compact `1.5B` self-hosted model achieves `100%` availability and valid JSON output while trading off complex Vietnamese extraction accuracy (`41.7%`), latency (`22.3s` p50), and `~1.5 GiB` RAM. Combining cloud failover with an optional Ollama profile keeps daily use fast while supporting local inference on demand.

---

## Quickstart

### Prerequisites
- Docker Engine or Docker Desktop with Docker Compose v2
- `git`

### 1. Clone and configure
```bash
git clone https://github.com/han-labs/corbenix.git
cd corbenix
cp .env.example .env
```
Edit `.env` and set a strong secret for `CORBENIX_API_TOKEN`. Cloud API keys (`Gemini`, `OpenRouter`, `Groq`) and Telegram credentials can be added in `.env` or configured encrypted at runtime under **AI Agent → Models & API**.

### 2. Launch the core stack
```bash
docker compose up -d --build
```
Verify services and database schema:
```bash
docker compose ps
curl http://localhost:8000/api/v1/health
docker compose exec -T api alembic check
```
Open `http://localhost:5173`, sign in with `CORBENIX_API_TOKEN`, and toggle `VI | EN` anytime.

### 3. Optional self-hosted local LLM (Ollama)
Ollama runs under the optional Docker Compose profile `selfhost` so the default stack stays lightweight:
```bash
docker compose --profile selfhost up -d ollama
docker compose exec ollama ollama pull qwen2.5:1.5b
```
In **AI Agent → Models & API**, choose `OpenAI-compatible` with base URL `http://ollama:11434/v1` (inside Docker) or `http://127.0.0.1:11434/v1` (host).

### 4. Run tests and benchmarks
```bash
# Backend unit, integration, architecture-boundary, and eval tests
docker compose exec -T api pytest tests/unit tests/integration tests/evals -q

# Frontend typecheck, lint, unit tests, and production build
npm --prefix apps/web run typecheck && npm --prefix apps/web run lint && npm --prefix apps/web test && npm --prefix apps/web run build

# Cross-platform watcher unit tests
python -m unittest apps/watcher/tests/test_watcher.py

# Reproducible benchmark harness (offline baseline, or with --live-db / --ollama-model)
python scripts/run_benchmarks.py
python scripts/run_benchmarks.py --runner docker --live-db --ollama-model qwen2.5:1.5b
```

---

## Architecture decisions and docs

| Document | Topic |
|---|---|
| [ADR-001](docs/adr/ADR-001-modular-monolith-single-postgres.md) | Modular monolith with single PostgreSQL 16 + `pgvector` over microservices |
| [ADR-002](docs/adr/ADR-002-deterministic-sql-vs-probabilistic-llm.md) | Separation between deterministic SQL state and probabilistic LLM extraction |
| [ADR-003](docs/adr/ADR-003-hybrid-rag-document-chunking-token-budget.md) | Hybrid RAG (`corbenix_unaccent` FTS + `pgvector` HNSW + RRF), document chunking, and token budget |
| [ADR-004](docs/adr/ADR-004-durable-langgraph-hitl-and-maker-critic.md) | Durable LangGraph checkpointing (`AsyncPostgresSaver`) for HITL and Maker–Critic curation |
| [ADR-005](docs/adr/ADR-005-bidirectional-mcp-and-permission-policy.md) | Bidirectional MCP with default-deny permission policy and non-blocking watchdog |
| [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | Reproducible evaluation metrics, cloud vs. Ollama comparison, and runtime RSS audits |

---

## License and author

- **Author:** **Huynh Gia Han** — [Portfolio](https://han-labs.github.io) · [GitHub](https://github.com/han-labs/corbenix)
- **License:** [Apache License 2.0](LICENSE) — mandatory attribution and brand asset rules apply per [NOTICE](NOTICE).
