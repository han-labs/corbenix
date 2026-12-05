# Delivery Plan — CORBENIX Phase 1

- **Status:** IMPLEMENTING (Plan revision: `2` — Parallel Wave Architecture + Official Logo + Git Remote + REQ-019 Authorship/Brand Protection; Contract version: `1.0`; Implementation authorized: **YES** — PO approved 2026-12-05T16:41+07:00)
- **Target Release:** Phase 1 — Modular Monolith & Honest Chief of Staff (`F1.1`, `F1.2`, `F1.3`)
- **Dispatch rule (PO-confirmed):** All implementation and review tasks MUST be dispatched directly to the 3 standalone role chats (`Dev1`, `Dev2`, `Reviewer`) in `ops/SESSIONS.md` via native `send_message` + `ops/messages/<role>/`. Coordinator MUST NOT launch subagents to substitute for `Dev1`, `Dev2`, or `Reviewer`.

---

## Objective, MVP, milestones & zero-conflict parallel wave plan
- **Objective:** Deliver a production-grade, locally runnable Dockerized Phase 1 vertical slice of **Corbenix** covering lossless multimodal capture, honest two-tier workspace + hybrid Context Packs + daily rhythm, durable LangGraph HITL approvals, OTel-compatible telemetry, Vietnamese Golden Dataset evals (>= 95% Zero-Drop Recall), and a clean, uncluttered Medieval-Vintage PWA Dashboard featuring the official Corbenix castle-corner logo (`assets/logo-corbenix-official.jpg`).
- **Parallel Wave Execution (Zero File Conflicts between DEV1 & DEV2):**
  1. **Wave 0 — Foundation (`T-001`, DEV2 exclusive bootstrap owner):**
     - Monorepo scaffold (`apps/api`, `apps/web`, `apps/watcher/.gitkeep`), Docker Compose (`postgres:16` + `pgvector`, `api` `--workers 1`, `web`, `/data/media` volume), lock ALL Phase 1 Python & Node deps, Alembic schema + `include_object` + trigger-maintained `search_tsv`, base pytest harness, AND two stub registrar files (`apps/api/app/core_routers.py` for DEV2 + `apps/api/app/agent_routers.py` for DEV1) imported by `main.py` so subsequent waves NEVER touch `main.py` concurrently!
  2. **Wave 1 — 100% Parallel (`T-002` DEV1 || `T-005` DEV2 — completely disjoint directories!):**
     - **DEV1 (`T-002`):** Backend Domain Engines strictly inside `apps/api/app/core/{llm_router,telemetry}.py`, `pricing.yaml`, `prompts/**`, `modules/{planning,memory,telemetry}/{repository,sql_engine,hybrid_search,service}.py`, and unit tests.
     - **DEV2 (`T-005`):** Full Medieval-Vintage Illuminated Ledger PWA Dashboard strictly inside `apps/web/**` (official Corbenic logo `assets/logo-corbenix-official.jpg` + PWA icons, 4-zone responsive desktop + 375px iPhone layout, Telemetry tab, typed API client & TanStack Query hooks against locked Contract v1.0, authenticated Blob media loader, Vitest unit tests + static build).
  3. **Wave 2 — 100% Parallel (`T-004` DEV1 || `T-003` DEV2 — disjoint modules & separate router registrars!):**
     - **DEV1 (`T-004`):** Lossless Multimodal Inbox LangGraph (`AsyncPostgresSaver` + Guardrail + fail-open), Inbox & authenticated Media REST, HITL `pending->resolving->approved|rejected` atomic service + Approvals REST, Telegram Bot Adapter, wired via `apps/api/app/agent_routers.py` + integration tests.
     - **DEV2 (`T-003`):** FastAPI v1 REST APIs for Planning/Memory/Telemetry/Watchdog standby (with `ApprovalReader` protocol reading `pending_approvals` table cleanly), Bearer Auth + CORS (`core/security.py`), APScheduler (`08:00`/`21:30` VN, hourly approval expiry, daily 7d audio purge), wired via `apps/api/app/core_routers.py` + integration tests.
  4. **Wave 3 — 100% Parallel (`T-006` DEV1 || `T-007` DEV2 — disjoint scopes!):**
     - **DEV1 (`T-006`):** Vietnamese Golden Dataset (>= 30 real samples) & Automated Eval Runner (`apps/api/tests/evals/**`, offline rule-based `StubProvider` + `--live`).
     - **DEV2 (`T-007`):** Live API-to-PWA integration polish (if any minor contract fix needed), disposable seed script (`scripts/seed_demo.py`), host-shell container-restart HITL test (`scripts/verify_restart_hitl.ps1`), Quickstart `README.md`, and full Live Browser E2E Journeys #1–#6 (1440px desktop & 375px iPhone).
  5. **Gate G5 — Mandatory Whole-Branch Review (`G5-WBR`, standalone QA/Reviewer):**
     - Cumulative diff audit from recorded `BASE_SHA` through integrated Phase 1 HEAD (plus relevant untracked files), full integrated `pytest` (`unit` + `integration` + `evals`), frontend lint/typecheck/build, container restart HITL + RSS <= 1.2 GB check, and independent live browser E2E Journeys #1–#6.
  6. **Gate G6 — Handover (Coordinator):** Full REQ -> AC -> Task -> Evidence report in Vietnamese, demo steps, limitations, and `DELIVERED` verdict.

---

## Feature baseline and integration plan
- **Feature ID:** `PHASE-1-CORE`
- **Git remote:** `origin` -> `https://github.com/han-labs/corbenix.git` (remote push held until explicit PO push authorization)
- **Base branch / immutable baseline commit (`BASE_SHA`):** `main` @ `fd8b50591483f236347dab2608cc18329ad459b4` (`chore: initialize corbenix workspace baseline, official logo, and Phase 1 spec/plan`)
- **Working feature branch:** `feat/phase1-corbenix-core`
- **Single-writer guarantee:** Every task card in `ops/tasks/<TASK-ID>.md` enforces non-overlapping `Allowed paths`, `plan_revision: 2`, `lease_generation`, and standalone worker ID (`ops/SESSIONS.md`).

---

## Task index (Plan revision 2 — Parallel Waves)

| Wave | ID | Summary | Requirements | Dependencies | Owner / exclusive file scope | Priority | Status | Task card / evidence |
|---|---|---|---|---|---|---|---|---|
| W0 | `T-001` | Monorepo bootstrap, Docker Compose (`postgres`+`pgvector`, `api` `--workers 1`, `web`, `/data/media`), lock ALL Phase 1 Python & Node deps (author `Huynh Gia Han`), Alembic schema (`include_object`, `corbenix_unaccent` trigger), `main.py` importing stub `core_routers.py` & `agent_routers.py`, copy official logo to `apps/web/public/` | REQ-001, REQ-002, REQ-017, REQ-019 | G2 auth | **DEV2** / `docker-compose.yml`, `.env.example`, `apps/api/{pyproject.toml,Dockerfile}`, `apps/api/alembic/**`, `apps/api/app/{main,config,core_routers,agent_routers}.py`, `apps/api/app/core/db.py`, `apps/api/app/modules/*/models.py`, `apps/api/tests/conftest.py`, `apps/web/{package.json,Dockerfile,vite.config.ts,tsconfig.json,public/**}`, `apps/watcher/.gitkeep` (remove unused empty template dirs) | P0 | DONE | `ops/reports/T-001-dev.md` / `ops/reports/T-001-review.md` (PASS) |
| W1 | `T-002` | Deterministic SQL Planning Engine, Vietnamese Hybrid Search + RRF Context Packs (768-d enforced), Bearer Auth `core/security.py` (`hmac.compare_digest` — ready for Wave 2!), LLM Router (rule-based `StubProvider` + Gemini/Groq/OpenRouter), YAML Prompt Registry & Telemetry Core | REQ-007, REQ-008, REQ-009, REQ-012, REQ-013, REQ-014, REQ-018 | `T-001` | **DEV1** / `apps/api/app/core/{security,llm_router,telemetry}.py`, `apps/api/app/core/pricing.yaml`, `apps/api/app/prompts/**`, `apps/api/app/modules/planning/{repository,sql_engine,service}.py`, `apps/api/app/modules/memory/{repository,hybrid_search,service}.py`, `apps/api/app/modules/telemetry/{repository,service}.py`, `apps/api/tests/unit/test_planning_memory_telemetry.py`, `apps/api/tests/unit/test_module_boundaries.py` | P0 | ASSIGNED | `ops/tasks/T-002.md` |
| W1 | `T-005` | Medieval-Vintage Illuminated Ledger PWA Dashboard (4 zones + Telemetry tab + subtle `by Huynh Gia Han` footer) using official Corbenic Castle logo (`assets/logo-corbenix-official.jpg`), typed Contract v1.0 API client, authenticated Blob image viewer, Vitest + build *(100% parallel with `T-002`!)* | REQ-015, REQ-019 | `T-001` | **DEV2** / `apps/web/src/**`, `apps/web/index.html`, `apps/web/tailwind.config.*`, `apps/web/vite.config.ts` (Workbox denylist `ADV-T001-01`) | P0 | ASSIGNED | `ops/tasks/T-005.md` |
| W2 | `T-004` | Lossless Multimodal Inbox LangGraph (`AsyncPostgresSaver` + Guardrail + fail-open), Inbox & Media REST, HITL `pending->resolving->approved|rejected` atomic service + Approvals REST, Telegram Bot Adapter, wired in `agent_routers.py` *(100% parallel with `T-003`!)* | REQ-003, REQ-004, REQ-005, REQ-006, REQ-011, REQ-014 | `T-002` | **DEV1** / `apps/api/app/modules/inbox/**` (except `models.py`), `apps/api/app/modules/approvals/**` (except `models.py`), `apps/api/app/channels/telegram_bot.py`, `apps/api/app/agent_routers.py`, `apps/api/tests/integration/test_inbox_hitl_telegram.py` | P0 | DRAFT | `ops/tasks/T-004.md` |
| W2 | `T-003` | FastAPI v1 REST APIs (Tasks/Context/Dashboard/Telemetry/Rhythm/Watchdog standby), CORS wiring, APScheduler (08:00/21:30 VN, hourly expiry, 7d audio purge), wired in `core_routers.py` *(100% parallel with `T-004`!)* | REQ-008, REQ-010, REQ-013, REQ-014 | `T-002` | **DEV2** / `apps/api/app/modules/planning/{schemas,rhythm_service,router}.py`, `apps/api/app/modules/memory/{schemas,router}.py`, `apps/api/app/modules/telemetry/{schemas,router}.py`, `apps/api/app/modules/watchdog/{schemas,router}.py`, `apps/api/app/scheduler.py`, `apps/api/app/core_routers.py`, `apps/api/tests/integration/test_api_and_scheduler.py` | P0 | DRAFT | `ops/tasks/T-003.md` |
| W3 | `T-006` | Vietnamese Golden Dataset (>= 30 real-world samples) & Automated Eval Runner (offline rule-based `StubProvider` + `--live`) *(100% parallel with `T-007`!)* | REQ-016 | `T-004` | **DEV1** / `apps/api/tests/evals/**` | P1 | DRAFT | `ops/tasks/T-006.md` |
| W3 | `T-007` | Phase 1 Docker Integration, Disposable Demo Seed, Host-Shell Container Restart HITL Script, `LICENSE` + `NOTICE` + Brand/Trademark protection (`Huynh Gia Han`) + Quickstart `README.md` & Full Live Browser E2E Journeys #1–#6 (1440px & 375px) *(100% parallel with `T-006`!)* | REQ-001, REQ-011, REQ-015, REQ-017, REQ-019 | `T-003`, `T-004`, `T-005` | **DEV2** / `README.md`, `LICENSE`, `NOTICE`, `scripts/seed_demo.py`, `scripts/verify_restart_hitl.ps1`, `docker-compose.yml` (tuning if needed) | P1 | DRAFT | `ops/tasks/T-007.md` |
| G5 | `G5-WBR` | Mandatory Whole-Branch Review of `PHASE-1-CORE` cumulative diff, full suite/evals/build, container restart HITL + RSS <= 1.2 GB check & independent live browser E2E #1–#6 | All REQ-001..REQ-019 | `T-001`..`T-007` DONE | **QA/Reviewer** standalone chat (read-only audit + test/browser execution; `ops/reports/PHASE-1-CORE-branch-review.md`) | P0 | DRAFT | `ops/reports/PHASE-1-CORE-branch-review.md` |

---

## Verification and final acceptance
- **Task Gate (G4):** Every task `T-001`..`T-007` requires Developer self-test report (`ops/reports/<TASK-ID>-dev.md`) + independent QA/Reviewer report (`ops/reports/<TASK-ID>-review.md`) from the standalone **Reviewer** chat. Only Coordinator marks a task `DONE`.
- **Feature Gate (G5 — Mandatory):** Cumulative Whole-Branch Review (`ops/reports/PHASE-1-CORE-branch-review.md`) covering full diff from `BASE_SHA` through integrated HEAD + untracked relevant files, full `pytest` (`unit` + `integration` + `evals`), frontend lint/typecheck/build, container restart HITL test, container RSS check, and independent live browser E2E journeys #1–#6.
- **Handover (G6):** Coordinator maps all Must REQs and feature ACs to evidence in Vietnamese and distinguishes Sprint Exit `DELIVERED` from Post-Release 2-week Soak and remote push/deploy.
