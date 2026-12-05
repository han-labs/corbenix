# Message
- id: 20261205T094300Z-coordinator-t001-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV2
- created_at_utc: 2026-12-05T09:43:00Z
- task: T-001
- plan_revision: 2
- lease_generation: 1
- actual_worker_id: 5e8459d6-d4cd-47c1-9118-dd597fd0da62
- reply_to: none
- correlation_id: assign-t001-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Gate G2 Implementation is AUTHORIZED by PO. You are assigned **T-001 (Wave 0 Monorepo Bootstrap, Docker Compose, DB Schema & Router Stubs)** as the sole active writer on branch `feat/phase1-corbenix-core` (from `main` @ `fd8b50591483f236347dab2608cc18329ad459b4`).

1. Read `ops/tasks/T-001.md`, `docs/SPEC.md` (§2 Data Model, §3 `/api/v1/health`, §4 Brand), `docs/PLAN.md` (rev 2), and `docs/LESSONS_LEARNED.md`.
2. Send an **ACK** first (confirming `task: T-001`, `plan_revision: 2`, `lease_generation: 1`, and your active worker ID) before editing files.
3. Implement strictly within `T-001`'s Allowed paths:
   - Monorepo scaffold (`apps/api`, `apps/web`, `apps/watcher/.gitkeep`), remove unused empty template `.gitkeep` folders (`backend/`, `frontend/`, `src/`, `tests/`).
   - `docker-compose.yml` (`pgvector/pgvector:pg16`, `api` `python:3.12-slim` `--workers 1` with `/data/media` volume, `web`), `.env.example`.
   - Lock ALL Phase 1 Python deps (incl. `asyncpg`, `psycopg[binary,pool]`, `langgraph`, `langgraph-checkpoint-postgres`, `apscheduler`, `python-telegram-bot`, `pyyaml`, `httpx`, `pgvector`, `pytest`, `pytest-asyncio`) and Node deps (`react`, `react-dom`, `@tanstack/react-query`, `lucide-react`, `vite-plugin-pwa`, `tailwindcss`, `vitest`, `@testing-library/react`), with author `"Huynh Gia Han"`.
   - Alembic initial migration + `alembic/env.py` `include_object` ignoring LangGraph `checkpoint*` tables + `vector` & `unaccent` extensions + `IMMUTABLE` `corbenix_unaccent` wrapper & trigger-maintained `search_tsv` + all 7 business tables with `user_id` UUID, 768-d vector HNSW indexes, and `pending_approvals` partial unique index `WHERE status IN ('pending', 'resolving')`.
   - `apps/api/app/main.py` importing stub `apps/api/app/core_routers.py` and `apps/api/app/agent_routers.py` (with extensible router + lifespan hooks so Wave 2 runs conflict-free!).
   - Copy official PO logo `assets/logo-corbenix-official.jpg` into `apps/web/public/` and wire PWA manifest icons cleanly.
4. Self-test ALL `AC-T001-01`..`AC-T001-05` with real commands (`docker compose up -d --build`, `alembic upgrade head`, `pytest tests/unit/test_health_and_schema.py -v`, `npm --prefix apps/web run typecheck`, `npm --prefix apps/web run build`, `docker stats --no-stream`), inspect `git status` / `git diff`, write `ops/reports/T-001-dev.md`, and send `REVIEW_READY` natively + mailbox to Coordinator `39d038bd-0be2-4b67-b399-ef97c4f9640b`. Do NOT self-approve or mark DONE.

## References / evidence
- `ops/tasks/T-001.md`
- `docs/SPEC.md`
- `docs/PLAN.md`
- `docs/TEST_STRATEGY.md`
- `assets/logo-corbenix-official.jpg`

## Blockers / next step / ACK requested
Immediate `ACK` (`correlation_id: assign-t001-gen1`), then execute `T-001` and report `REVIEW_READY` with real command outputs and evidence.
