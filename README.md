<div align="center">

<img src="apps/web/public/corbenix-castle-mark.png" alt="Corbenix Logo" width="84" />

# Corbenix — Personal Work Sanctuary

**Self-Hosted Multi-Agent AI Workspace, Hybrid RAG Knowledge Base & Local Coding-Agent Control Tower**

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![LangGraph](https://img.shields.io/badge/LangGraph-Stateful_Agents-1C3C3C)](https://langchain-ai.github.io/langgraph/)
[![PostgreSQL 16 + pgvector](https://img.shields.io/badge/PostgreSQL_16-pgvector-4169E1?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![React 19 + TypeScript](https://img.shields.io/badge/React_19-TypeScript-61DAFB?logo=react&logoColor=111)](https://react.dev/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Ollama Self-Hosted](https://img.shields.io/badge/LLM-Cloud_%2B_Ollama-334633)](https://ollama.com/)
[![MCP 2025-03-26](https://img.shields.io/badge/MCP-Bidirectional-586D3A)](https://modelcontextprotocol.io/)
[![CI](https://github.com/han-labs/corbenix/actions/workflows/ci.yml/badge.svg)](https://github.com/han-labs/corbenix/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-C9A25B.svg)](LICENSE)

[Architecture](#system-architecture) · [Interface Showcase](#interface-showcase) · [Benchmarks](#evaluation--resource-benchmarks) · [Quickstart](#quickstart-under-5-minutes) · [ADRs](#architecture-decisions--engineering-docs)

</div>

<p align="center">
  <img src="docs/screenshots/login-en.png" alt="Corbenix Login Screen" width="96%" />
</p>

---

## Overview

**Corbenix** is a self-hosted, single-user AI engineering workstation built around one strict architectural principle: **keep operational state deterministic in PostgreSQL, and bound probabilistic LLM synthesis inside stateful LangGraph workflows, versioned YAML prompts, and durable Human-in-the-Loop (HITL) approvals.**

Designed for real daily technical work on consumer hardware (`~221 MiB` total Docker stack RSS), Corbenix combines:
- **3 Production LangGraph Workflows:**
  1. **Liod ReAct Personal Agent** — multi-thread chat with **12 typed tools**, prompt-injection & secret-redaction guardrails, inline HITL approval buttons, and a **3-tier memory architecture** (bounded working window + rolling LLM semantic compaction + shared `pgvector` long-term memory).
  2. **Maker–Critic AI Tech Digest** — curated RSS/Atom AI engineering feeds with deterministic clickbait/drama filtering (`100%`) and bounded Maker–Critic citation verification (`100%` grounding precision).
  3. **Lossless Multimodal Inbox** — captures text, voice (Groq Whisper STT / Web Speech), images, and Telegram messages into immutable `raw_provenance` rows before structured task/context extraction with header-date inheritance.
- **Document RAG & Hybrid Search:** Parses `.pdf` (`pypdf`), `.md`, and `.txt` documents into overlapping citation-aware chunks (`900` chars / `150` overlap), fusing `pgvector` 768-d HNSW cosine search with PostgreSQL `corbenix_unaccent` GIN Full-Text Search via **Reciprocal Rank Fusion (`k = 60`)**.
- **Cloud + Self-Hosted LLM Routing:** Encrypted multi-provider failover (`Gemini` → backup keys → `OpenRouter` → `Groq` → local `OpenAI-compatible / Ollama`), versioned YAML Prompt Registry with KV-cache prefix alignment, LRU TTL embedding cache, and smart memory-extraction RPM gating.
- **Agent Station & Bidirectional MCP:** Real-time WebSocket monitoring for local coding agents (`Codex` & `Antigravity`) via a `< 20 MiB` stdlib-only Windows Watcher, mobile-friendly emoji-tagged Telegram alerts (`📋` / `🛡️` / `🤖`), and a default-deny MCP server/client bridge.
- **Bilingual Web PWA (`VI | EN`):** Instant 1-click Vietnamese/English interface switching, personal 4-column Kanban board, task archive vs. 7-day soft-delete Trash isolation, and balanced Pass/Fail observability.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Clients["User & Agent Surfaces"]
        PWA["React 19 + TS PWA<br/>(VI / EN, Kanban, Liod, Monitor)"]
        TG["Telegram Bot<br/>(Long Polling · 📋 / 🛡️ / 🤖)"]
        Watcher["Local Watcher & Hooks<br/>(Stdlib Python · ~19.6 MiB RSS)"]
        ExtMCP["External Coding Agents<br/>(Codex / Antigravity via MCP)"]
    end

    subgraph API["FastAPI Modular Monolith (Python 3.12 · INV-5 Enforced)"]
        Router["Authenticated REST, WS & MCP Gateway"]
        subgraph Graphs["Stateful LangGraph Workflows"]
            Liod["Liod ReAct Agent<br/>(12 Tools · Multi-Thread · Guardrails)"]
            Inbox["Lossless Inbox Graph<br/>(AsyncPostgresSaver · Durable HITL)"]
            Digest["Maker–Critic Digest<br/>(Drama Filter · Citation Grounding)"]
        end
        subgraph CoreAI["AI & Knowledge Core"]
            LLMRouter["Multi-Provider Failover Router<br/>(Prompt Registry · Prefix Cache · LRU Embed)"]
            RAG["Hybrid RAG & 3-Tier Memory<br/>(PDF/MD Chunker · Token Budget · RRF k=60)"]
            Watchdog["Async Watchdog & Telemetry<br/>(Anti-Spam Alerts · FinOps Spans)"]
        end
    end

    subgraph Data["Persistence & Inference"]
        PG[("PostgreSQL 16 + pgvector<br/>(SQL State · HNSW · FTS · Checkpoints)")]
        Cloud["Cloud LLM / STT APIs<br/>(Gemini · OpenRouter · Groq)"]
        Ollama["Optional Self-Hosted LLM<br/>(Docker Profile: Ollama)"]
    end

    PWA <-->|REST + WebSocket| Router
    TG <-->|Long Polling| Router
    Watcher -->|Heartbeats| Router
    ExtMCP <-->|JSON-RPC / stdio MCP| Router

    Router --> Graphs
    Router --> Watchdog
    Graphs --> CoreAI
    CoreAI --> PG
    Watchdog --> PG
    LLMRouter -->|Primary / Failover| Cloud
    LLMRouter -.->|Optional Local Profile| Ollama
```

---

## Interface Showcase

All screenshots below are captured live from the running Docker stack in **English (`EN`)** mode (user task text remains in its original language).

### Personal Kanban Board & Multi-Thread Liod AI Agent
| Deterministic 4-Column Kanban Board | Liod Agent (12 Tools · Multi-Thread · Shared LTM) |
|---|---|
| <img src="docs/screenshots/board-en.png" alt="Corbenix Kanban Board" width="100%" /> | <img src="docs/screenshots/liod-en.png" alt="Liod Multi-Thread AI Agent" width="100%" /> |

### Balanced Pass/Fail Observability & Real-Time Agent Station
| Monitor (Pass/Fail Telemetry & Master–Detail AI Surfaces) | Agent Station (Codex & Antigravity WebSocket + Telegram Alerts) |
|---|---|
| <img src="docs/screenshots/monitor-en.png" alt="Corbenix Monitor View" width="100%" /> | <img src="docs/screenshots/agent-station-en.png" alt="Corbenix Agent Station" width="100%" /> |

---

## Evaluation & Resource Benchmarks

All metrics below are empirically measured on real local runs via `scripts/run_benchmarks.py` and recorded verbatim in [docs/BENCHMARKS.md](docs/BENCHMARKS.md) (zero fabricated metrics).

### Core Quality, Retrieval & Footprint Gates
| Benchmark Suite | Key Measured Result | Target / Gate | Status |
|---|---|---|---|
| **Lossless Inbox & Guardrails** (`36` VN/IT samples, offline baseline) | `100.0%` Zero-Drop Recall · `100.0%` HITL & Injection Defense · `152.2 ms` P50 | `>= 95%` recall · `100%` defense | **PASS** |
| **AI Tech Digest Maker–Critic** (`20` drama + `18` grounding cases) | `100.0%` Drama Filter (`20/20`) · `100.0%` Citation Grounding (`0` hallucination leaks) | `>= 95%` drama · `>= 98%` grounding | **PASS** |
| **Hybrid RAG Retrieval** (`14` EN/VI docs, `12` queries, Postgres + `pgvector`) | **Hybrid RRF (`k=60`): `0.9167` Recall@5 / `0.9167` MRR** *(vs. FTS-only `0.8333`)* | `>= 0.90` Recall@5 · `>= 0.80` MRR | **PASS** |
| **Document Chunker & Token Budget** (`9,701` chars -> `11` chunks) | Parse `1.58 ms` · `trim_context_chunks` (`1,800` tokens) `1.94 ms` P50 | Sub-10 ms local overhead | **PASS** |
| **Docker Compose Stack Footprint** (`postgres + api + web`) | **`221.19 MiB` (`0.216 GiB`) total RSS** · Multi-stage API image **`285 MB`** | `<= 1.20 GiB` stack budget | **PASS** |
| **Local Windows Watcher** (`apps/watcher`, Python stdlib only) | **`19.63 MiB` RSS** · `7/7` cross-platform unit tests (Windows + Linux CI) | `< 30 MiB` RSS | **PASS** |

### Live Cloud API vs. Self-Hosted Local LLM Comparison
Measured on the exact same **12-sample Vietnamese structured-JSON & safety subset** (`inbox_capture` -> Pydantic `CaptureExtractionResult`):

| Runtime Mode | Provider / Model | JSON Valid % | Task Extraction Accuracy % | Latency P50 / P95 | Avg Tokens (In / Out) | Runtime Footprint / Cost |
|---|---|---|---|---|---|---|
| **Cloud API (`--live-db`)** | `gemini / gemini-3.5-flash-lite` *(live failover from 503)* | **66.7%** *(8/8 served valid, 4 transient 503s)* | **58.3%** *(87.5% on served calls)* | `7,518.8 ms / 12,486.7 ms` | `953.8 / 183.2` | `$0.00` (Free Tier) |
| **Self-Hosted (`--ollama-model`)** | `openai_compatible / qwen2.5:1.5b` (Docker CPU) | **100.0%** *(12/12, zero network errors)* | **41.7%** *(5/12)* | `22,344.1 ms / 42,459.3 ms` | `922.8 / 504.4` | `corbenix-ollama`: `1,530.88 MiB` (`$0.00` API) |

> **Key Engineering Takeaway:** On CPU-only consumer hardware, a compact `1.5B` self-hosted model achieves `100%` uptime and `100%` valid JSON formatting but trades off nuanced Vietnamese extraction accuracy (`41.7%`), latency (`22.3s` P50), and `~1.5 GiB` RAM. Combining Cloud API failover with an optional local Ollama profile lets Corbenix stay fast and accurate online while supporting air-gapped self-hosted inference on demand.

---

## Quickstart (Under 5 Minutes)

### Prerequisites
- Docker Engine / Docker Desktop with Docker Compose v2
- `git`

### 1. Clone & Configure
```bash
git clone https://github.com/han-labs/corbenix.git
cd corbenix
cp .env.example .env
```
Edit `.env` and set a strong secret for `CORBENIX_API_TOKEN` (used as Bearer token for the Web UI, API, WebSocket, and MCP endpoint). Cloud LLM keys (`Gemini`, `OpenRouter`, `Groq`) and Telegram bot credentials can be added either in `.env` or encrypted at runtime via **AI Agent → Models & API**.

### 2. Launch the Core Stack (`~221 MiB` RAM)
```bash
docker compose up -d --build
```
Verify services and schema integrity:
```bash
docker compose ps
curl http://localhost:8000/api/v1/health
docker compose exec -T api alembic check
```
Open **`http://localhost:5173`**, sign in with your `CORBENIX_API_TOKEN`, and toggle **`VI | EN`** anytime.

### 3. Optional Self-Hosted Local LLM (Ollama Profile)
Ollama is isolated under Docker Compose profile `selfhost` so normal runs stay lightweight:
```bash
docker compose --profile selfhost up -d ollama
docker compose exec ollama ollama pull qwen2.5:1.5b
```
Then configure provider **`OpenAI-compatible`** in **AI Agent → Models & API** with Base URL `http://ollama:11434/v1` (inside Docker) or `http://127.0.0.1:11434/v1` (host).

### 4. Reproduce Benchmarks & Automated Tests
```bash
# Backend unit, integration, architecture-boundary (INV-5/INV-6) & eval suites (157+ tests)
docker compose exec -T api pytest tests/unit tests/integration tests/evals -q

# Frontend typecheck, ESLint, Vitest (18 tests) & production build
npm --prefix apps/web run typecheck && npm --prefix apps/web run lint && npm --prefix apps/web test && npm --prefix apps/web run build

# Cross-platform Watcher unit tests (7 tests)
python -m unittest apps/watcher/tests/test_watcher.py

# Reproducible benchmark harness (offline baseline, or add --live-db / --ollama-model)
python scripts/run_benchmarks.py
python scripts/run_benchmarks.py --runner docker --live-db --ollama-model qwen2.5:1.5b
```

---

## Operations: Backup, Restore & Local Agent Watcher

```powershell
# Timestamped PostgreSQL backup (stored under gitignored ./data/backups/)
powershell -ExecutionPolicy Bypass -File scripts/backup_db.ps1 -OutFile data/backups/corbenix_backup.sql

# Verified database restore
powershell -ExecutionPolicy Bypass -File scripts/restore_db.ps1 -BackupFile data/backups/corbenix_backup.sql -Force

# Install lightweight local Windows Watcher & IDE hooks (< 20 MiB RAM)
powershell -ExecutionPolicy Bypass -File apps/watcher/install_windows.ps1
```

- **MCP Server:** Streamable HTTP at `POST /api/v1/mcp` and stdio bridge via `python -m app.modules.mcp.stdio_bridge`.
- **External MCP Client Registry:** Configured via `apps/api/mcp_servers.json` (`default-deny` policy; secrets referenced strictly by env var name in `headers_env`).

---

## Architecture Decisions & Engineering Docs

| Document | Topic |
|---|---|
| [ADR-001](docs/adr/ADR-001-modular-monolith-single-postgres.md) | Modular Monolith with Single PostgreSQL 16 + `pgvector` Over Microservices |
| [ADR-002](docs/adr/ADR-002-deterministic-sql-vs-probabilistic-llm.md) | Strict Separation of Deterministic SQL State vs. Probabilistic LLM Extraction |
| [ADR-003](docs/adr/ADR-003-hybrid-rag-document-chunking-token-budget.md) | Hybrid RAG (`corbenix_unaccent` FTS + 768-d HNSW + RRF `k=60`), Document Chunking & Token Budget |
| [ADR-004](docs/adr/ADR-004-durable-langgraph-hitl-and-maker-critic.md) | Durable LangGraph Checkpointing (`AsyncPostgresSaver`) for HITL & Bounded Maker–Critic Curation |
| [ADR-005](docs/adr/ADR-005-bidirectional-mcp-and-permission-policy.md) | Bidirectional MCP Architecture with Default-Deny `PermissionPolicy` & Non-Blocking Watchdog |
| [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | Reproducible Automated Evaluations, Cloud vs. Ollama Table & Runtime RSS Audits |

---

## License & Author

- **Author:** **Huynh Gia Han** — [Portfolio (han-labs.github.io)](https://han-labs.github.io) · [GitHub](https://github.com/han-labs/corbenix)
- **License:** [Apache License 2.0](LICENSE) — mandatory attribution and trademark/brand asset reservation terms apply per [NOTICE](NOTICE).
