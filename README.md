<p align="center">
  <img src="assets/logo-corbenix-official.jpg" alt="Corbenix Official Castle Crest Logo" width="112" />
</p>

<h1 align="center">Corbenix</h1>

<p align="center">
  <strong>Honest Chief of Staff &amp; Local-First Personal Command Workspace</strong><br />
  <strong>Created by Huynh Gia Han</strong> · Licensed under <a href="LICENSE">Apache 2.0</a>
</p>

---

Corbenix is a local-first personal Chief of Staff built to eliminate dropped messages, false priority bloat, and unsafe autonomous edits. It combines a FastAPI + LangGraph Modular Monolith, PostgreSQL 16 + `pgvector` hybrid memory, a Telegram Long Polling capture/approval adapter, and a calm Vietnamese Medieval–Vintage PWA Dashboard (`Hôm nay`, `Tất cả việc`, `Chờ duyệt`, `Trạm tác tử`, `Thống kê`).

## Phase 1 Core Capabilities

1. **Zero-Drop Lossless Capture (`inbox_raw` First):**
   - Captures messy multi-item Vietnamese text, URLs, forwarded notes, voice recordings (Whisper), and screenshots via Telegram Bot (`TELEGRAM_ALLOWED_USER_ID` allowlist) or Web Quick Capture (`POST /api/v1/inbox/capture`).
   - Persists the raw message in PostgreSQL **before** any LLM call and includes a deterministic **Lossless Guardrail** (single repair retry + fail-open raw-backed task). Inspect original sources anytime via **`Xem tin nhắn gốc`**.
2. **Deterministic Today Priority + 100% 4-Area Ledger:**
   - Strictly separates deterministic SQL sorting from probabilistic LLM drafting: top **3 việc ưu tiên hôm nay** (manual pin → overdue → important & due ≤ 48h → earliest due → important → oldest) paired with LLM 2–5 minute **`Gợi ý bước đầu`** and **`Tài liệu liên quan`**, plus 100% of remaining tasks organized across 4 fixed life areas (*Công việc, Học tập, Dự án cá nhân, Đời sống*).
   - Conditional SQL alerts flag deadline overload (≥ 3 tasks on the same Vietnam calendar day) and untouched stale tasks (> 5 days).
3. **Vietnamese Hybrid Memory Search:**
   - Combines `unaccent` + `simple` PostgreSQL full-text search with 768-dimensional `pgvector` HNSW cosine similarity and Reciprocal Rank Fusion (`RRF k=60`).
4. **Durable Human-in-the-Loop Approvals (`Chờ duyệt`):**
   - Risky mutations requested via chat/AI (edit, delete, or reschedule existing tasks) pause via LangGraph `interrupt()` and checkpoint into PostgreSQL (`AsyncPostgresSaver`), surviving API container restarts and resolving idempotently via Web UI or Telegram Inline Keyboard. Direct manual Web UI actions remain instant (with a delete confirmation modal).
5. **Versioned Prompts, Cost Ledger (`$5/month` target) & Offline Eval Gate:**
   - YAML Prompt Registry (`apps/api/app/prompts/*.yaml`) + OTel-compatible `agent_traces` and `llm_usage_logs` (`Thống kê`), plus offline `StubProvider` zero-spend mode alongside Gemini / Groq / OpenRouter routing.
6. **Honest Phase-2 Standby (`Trạm tác tử`):**
   - Windows desktop coding agent hooks (`apps/watcher`) activate in Phase 2; Phase 1 honestly shows standby mode without simulating fake agent sessions.

---

## Quickstart (Local Docker Compose)

> **Prerequisites:** Docker Desktop (with Compose v2), Python 3.12+ (optional for running host helper scripts), Node.js 20+ (optional for running frontend checks directly on host).

1. **Create your local `.env` from the template (never commit `.env`):**

```bash
cp .env.example .env
```

Review `.env`:
- `CORBENIX_API_TOKEN` defaults to `change-me-local-dev-token` for local setup — change it before exposing beyond localhost.
- `LLM_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, and `STT_PROVIDER=stub` work out-of-the-box with zero external API keys or spend. Set `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, and `TELEGRAM_BOT_TOKEN` + `TELEGRAM_ALLOWED_USER_ID` when enabling live providers.

2. **Start PostgreSQL (`pgvector:pg16`), FastAPI (`:8000`), and Web PWA (`:5173`):**

```bash
docker compose up -d --build
```

The `api` container automatically runs `alembic upgrade head` on boot. Verify readiness:

```bash
curl http://localhost:8000/api/v1/health
```

3. **Optional — Load disposable Vietnamese demo data:**

```bash
python scripts/seed_demo.py
```

Pass `--reset` to clear existing default-user rows and re-seed fresh sample tasks across all 4 life areas, context notes, overload alert demo, `Xem tin nhắn gốc` provenance, and one pending `Chờ duyệt` approval.

4. **Open the Dashboard:**

Visit `http://localhost:5173/`, enter your `CORBENIX_API_TOKEN` in **`Mã truy cập cục bộ`**, and click **`Mở bàn làm việc`**.

---

## Verification & Quality Gates

- **Backend unit & integration tests (PostgreSQL + `pgvector` + LangGraph HITL + APScheduler):**
  ```bash
  docker compose exec -T api pytest tests/unit tests/integration -v
  ```
- **Offline agent evaluation suite (`StubProvider` — zero external API spend):**
  ```bash
  docker compose exec -T api pytest tests/evals -v
  ```
- **Restart HITL durability proof (host PowerShell — pauses via `/inbox/capture`, runs `docker compose restart api`, resolves once, checks idempotent `409` duplicate rejection):**
  ```powershell
  .\scripts\verify_restart_hitl.ps1
  ```
- **Frontend checks (`typecheck`, `lint`, `vitest`, `vite build`):**
  ```bash
  npm --prefix apps/web run typecheck
  npm --prefix apps/web run lint
  npm --prefix apps/web run test
  npm --prefix apps/web run build
  ```
- **Container footprint check (Phase 1 target ≤ 1.2 GB combined RSS):**
  ```bash
  docker stats --no-stream
  ```

---

## Architecture Overview

```text
corbenix/
├── apps/
│   ├── api/                 # FastAPI + LangGraph + SQLAlchemy Async Modular Monolith
│   │   ├── app/core/        # DB, Security, LLMRouter, Pricing/Telemetry, Module Boundaries
│   │   ├── app/modules/     # inbox, planning, memory, approvals, telemetry, watchdog
│   │   ├── app/channels/    # Telegram Bot Long Polling adapter
│   │   ├── app/prompts/     # Versioned YAML prompt templates
│   │   └── tests/           # unit/, integration/, evals/ (30+ VN Golden Dataset)
│   ├── web/                 # React 19 + TypeScript + Vite + Tailwind Medieval-Vintage PWA
│   └── watcher/             # Phase 2 Windows native desktop hook bridge (placeholder)
├── assets/                  # Official Corbenix castle logo asset
├── scripts/                 # seed_demo.py & verify_restart_hitl.ps1
├── LICENSE                  # Apache License 2.0 (Copyright 2026 Huynh Gia Han)
├── NOTICE                   # Mandatory attribution & brand/logo reservation
└── docker-compose.yml       # Postgres 16 (pgvector), API (:8000), Web (:5173)
```

---

## License, Authorship & Brand Protection

- **Copyright:** `Copyright 2026 Huynh Gia Han`
- **Source Code License:** Released under the **[Apache License, Version 2.0](LICENSE)**.
- **Attribution & Trademarks ([`NOTICE`](NOTICE)):** Under Apache 2.0 Section 4(d), all forks and derivative distributions must retain the [`NOTICE`](NOTICE) file and attribute **Huynh Gia Han** as original creator. Under Apache 2.0 Section 6, the **Corbenix** product name and official Corbenic Castle logo (`assets/logo-corbenix-official.jpg` and derived icons) remain reserved brand assets of **Huynh Gia Han** and may not be used by forks to imply official affiliation or endorsement without prior written consent.
