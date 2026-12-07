# Corbenix

**Honest Chief of Staff & Async Agent Control Tower** — a self-hosted, single-user AI engineering workstation built around one transparent core rule: **deterministic operational state in PostgreSQL, probabilistic synthesis strictly bounded in LangGraph & YAML prompts**.

- **License:** [Apache License 2.0](LICENSE) with mandatory attribution and brand asset rules in [NOTICE](NOTICE).
- **Author & Copyright:** Copyright 2026 **Huynh Gia Han** ([https://github.com/han-labs/corbenix](https://github.com/han-labs/corbenix)).

---

## Core Capabilities

### Phase 1 — Lossless Inbox, Deterministic Planning & Hybrid Memory
- **Lossless Multimodal Inbox:** Every quick capture (text, voice audio, image, Telegram message) writes an immutable `InboxRaw` row before LangGraph extraction runs (`AsyncPostgresSaver` checkpoints). Destructive mutations or deletes always pause cleanly via Human-in-the-Loop (`PendingApproval` with 24h TTL) across API restarts.
- **Deterministic SQL Planning Dashboard:** Tier 1 daily focus slots, Tier 2 backlog triage, overload warnings, and stale-task surfacing are computed strictly in SQL queries (`PlanningService`), never hallucinated by an LLM.
- **Vietnamese + Technical Hybrid RAG Memory:** Combines PostgreSQL GIN full-text search using `corbenix_unaccent` with 768-d `pgvector` HNSW cosine search fused by Reciprocal Rank Fusion (`k = 60`).
- **FinOps & Traceability:** Every LLM call records provider, model, SHA-256 prompt template version, latency, token counts, and estimated USD spend against `MONTHLY_BUDGET_USD`.

### Phase 2 — Agent Control Tower (Watchdog, Bidirectional MCP & Runtime LLM Config)
- **Windows Agent Watchdog:** Lightweight stdlib-only local daemon (`apps/watcher/daemon.py`, `< 30 MB` RSS) and IDE/CLI hook bridge (`apps/watcher/hook_bridge.py`) reporting Antigravity/Codex/Claude session states over WebSocket (`4401` token validation, heartbeat keepalive, anti-spam dedup/cooldown).
- **Bidirectional MCP (Model Context Protocol `2025-03-26`):**
  - **Corbenix MCP Server** (`/mcp` Streamable HTTP and `apps.modules.mcp.stdio_bridge`) exposes safe read tools (`list_tier1_tasks`, `search_context`, `get_task_detail`), heartbeat updates (`report_agent_progress`), and HITL write proposals (`propose_task_update`).
  - **External MCP Client Policy** (`apps/api/mcp_servers.json` / `CORBENIX_MCP_SERVERS_PATH`) enforces **default-deny**: only explicitly allowlisted `read_tools` run automatically; `write_tools` and unlisted tools require human approval (`ApprovalRequiredError`), with secrets resolved solely via env var names (`headers_env`).
- **Runtime LLM & Sandbox Console:** Configure primary + ordered backup providers (`gemini`, `groq`, `openrouter`, or local/self-hosted `openai_compatible` such as Ollama) and test prompt sandboxes in Settings without restarting containers, plus optional Trello board sync.

### Phase 3 — AI Tech Digest, Document RAG & Open-Source Packaging
- **Curated AI Tech Digest:** Fetches whitelisted RSS/Atom engineering blogs, deduplicates semantically by embedding similarity, rejects clickbait/drama deterministically (`classify_drama_clickbait`), and verifies factual/URL/metric grounding through a bounded **Maker–Critic** LangGraph loop (`max_revisions=1`) with Saved Bookmarks and Reader drawer.
- **Document RAG & Token Budget:** Uploads `.pdf` (`pypdf`), `.md`/`.markdown`, and `.txt` files (`<= 10 MiB`), extracts overlapping `900`-char (`150`-char overlap) citation-aware chunks preserving PDF page numbers and Markdown headings, and answers grounded questions within Unicode/Vietnamese token budgets (`trim_context_chunks`).
- **Production Packaging:** Multi-stage API Docker image, structured single-line JSON logs (`CORBENIX_LOG_FORMAT=json`) with automatic `Bearer` and secret key redaction, PostgreSQL backup/restore scripts, GitHub Actions CI, ADRs, and reproducible benchmark runner.

---

## Self-Host Quickstart (Under 10 Minutes)

### Prerequisites
- Docker Engine / Docker Desktop with Docker Compose v2 (`docker compose version`)
- `git`, and PowerShell (on Windows) or `bash` (on Linux/macOS)

### 1. Clone & Configure Environment
```bash
git clone https://github.com/han-labs/corbenix.git
cd corbenix
cp .env.example .env
```

Edit `.env` before starting:
1. **Required:** Set a strong random secret for `CORBENIX_API_TOKEN` (used as Bearer token for API, Web UI, Watchdog WS, and MCP `/mcp`).
2. **Optional (can leave `stub` for zero-cost offline mode):** Set `LLM_PROVIDER` (`gemini`, `groq`, `openrouter`, or keep `stub`) and add matching API keys, or configure Ollama at runtime via **Settings -> LLM & Integrations**.
3. **Optional:** Set `POSTGRES_PASSWORD` (matching `DATABASE_URL` password) and `TELEGRAM_BOT_TOKEN` + `TELEGRAM_ALLOWED_USER_ID` if enabling the Telegram bot.

### 2. Start the Stack
```bash
docker compose up -d --build
```

Verify services are healthy:
```bash
docker compose ps
curl http://localhost:8000/api/v1/health
```

Open the Web UI at `http://localhost:5173`, enter your `CORBENIX_API_TOKEN` once on the login prompt, and verify your system health indicator.

### 3. Run Database Migrations / Schema Check
The API container automatically runs `alembic upgrade head` on startup. To verify zero schema drift:
```bash
docker compose exec -T api alembic check
```

---

## Using Local LLMs (Ollama / OpenAI-Compatible) & Live Evals

Corbenix supports any OpenAI-compatible inference server (Ollama, vLLM, LM Studio) alongside cloud providers:
1. Run Ollama locally (for example, `ollama serve` with `ollama pull qwen2.5:7b`).
2. In the Web UI, open **Settings -> LLM & Integrations**, select provider `openai_compatible`, and enter:
   - **Base URL:** `http://host.docker.internal:11434/v1` (when API runs in Docker Compose) or `http://127.0.0.1:11434/v1` (local Python)
   - **Model:** your local model tag (for example `qwen2.5:7b`)
   - **API Key:** any non-empty placeholder accepted by your server (for example `ollama`)
3. Optionally configure **Benchmark Runner `--live` mode** to validate real external API keys cleanly without fabricating metrics:
   ```bash
   # Offline deterministic baseline + watcher + Docker/Watcher RSS footprint
   python scripts/run_benchmarks.py

   # Live provider run (requires real provider keys in .env or passed via CLI/env)
   python scripts/run_benchmarks.py --live --provider gemini
   ```
   Detailed methodology and real measured results are recorded in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

---

## Backup, Restore & Local Watchdog

### PostgreSQL Backup & Restore (PowerShell)
```powershell
# Create timestamped SQL dump under ./data/backups/ (gitignored via data/)
powershell -ExecutionPolicy Bypass -File scripts/backup_db.ps1 -OutFile data/backups/corbenix_backup.sql

# Restore from dump (pass -Force for non-interactive confirmation + verify table counts & API health)
powershell -ExecutionPolicy Bypass -File scripts/restore_db.ps1 -BackupFile data/backups/corbenix_backup.sql -Force
```

### Windows Agent Watchdog & MCP Bridge
- **Install Watchdog daemon / hooks (Windows):** Inspect [apps/watcher/README.md](apps/watcher/README.md) and run `apps/watcher/install_windows.ps1`.
- **External MCP servers:** Copy or edit `apps/api/mcp_servers.json` (mounted at `/app/mcp_servers.json`, overridable via `CORBENIX_MCP_SERVERS_PATH`). Never embed credentials inside JSON; reference env var names in `headers_env`.
- **Stdio MCP Server (local agent clients):** Run `python -m app.modules.mcp.stdio_bridge` inside the API environment.

---

## Architecture & Documentation

Architecture Decision Records live in `docs/adr/`:
- [ADR-001: Modular Monolith with Single PostgreSQL 16 + pgvector Over Microservices](docs/adr/ADR-001-modular-monolith-single-postgres.md)
- [ADR-002: Strict Separation Between Deterministic SQL State and Probabilistic LLM Extraction](docs/adr/ADR-002-deterministic-sql-vs-probabilistic-llm.md)
- [ADR-003: Hybrid RAG Pipeline (`corbenix_unaccent` FTS + 768-d pgvector HNSW + RRF `k=60`, `pypdf` Chunking & Token Budget)](docs/adr/ADR-003-hybrid-rag-document-chunking-token-budget.md)
- [ADR-004: Durable LangGraph Checkpointing (`AsyncPostgresSaver`) for HITL & Bounded Maker–Critic Curation](docs/adr/ADR-004-durable-langgraph-hitl-and-maker-critic.md)
- [ADR-005: Bidirectional MCP Architecture with Default-Deny `PermissionPolicy` and Non-Blocking Watchdog](docs/adr/ADR-005-bidirectional-mcp-and-permission-policy.md)

Additional engineering references:
- [docs/BENCHMARKS.md](docs/BENCHMARKS.md) — Automated offline/live evaluation metrics and runtime RSS footprint
- [docs/SPEC.md](docs/SPEC.md) — Functional and non-functional specification
- [docs/TEST_STRATEGY.md](docs/TEST_STRATEGY.md) — Automated quality gates & failure testing strategy

---

## Verification Commands

```bash
# Full backend unit, integration, and eval suites (inside running API container)
docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider

# Windows Watchdog unit tests
python -m unittest apps/watcher/tests/test_watcher.py

# Frontend quality gates
cd apps/web && npm run typecheck && npm run lint && npm run test && npm run build

# Benchmark harness + BENCHMARKS.md regeneration
python scripts/run_benchmarks.py
```

---

## Attribution & Branding Notice

Licensed under the [Apache License, Version 2.0](LICENSE). Under Apache 2.0 Sections 4(d) and 6 (detailed in [NOTICE](NOTICE)), redistributions and forks must preserve original copyright attribution to **Huynh Gia Han** and must not reuse the **Corbenix** trademark or official Corbenic Castle logo assets to imply endorsement or official authorship.
