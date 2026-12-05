# Message
- id: 20261205T111100Z-coordinator-t003-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV2
- created_at_utc: 2026-12-05T11:11:00Z
- task: T-003
- plan_revision: 2
- lease_generation: 1
- actual_worker_id: 5e8459d6-d4cd-47c1-9118-dd597fd0da62
- reply_to: none
- correlation_id: assign-t003-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Wave 1 (`T-002` QA PASS + `T-005` DONE) is committed cleanly on `feat/phase1-corbenix-core`.
You are assigned **T-003 (Wave 2 FastAPI v1 REST APIs, CORS, Daily Rhythm & APScheduler)** — running **100% in parallel** with DEV1 (`T-004`).

1. Read `ops/tasks/T-003.md`, `docs/SPEC.md` (§3), **`apps/web/src/types/corbenix.ts`** (match every single response/request field 100% verbatim so `T-005`'s React PWA works out of the box!), and `T-002` services (`apps/api/app/core/security.py`, `modules/{planning,memory,telemetry}/service.py`). Also address QA advisory `ADV-T002-01` (ensure `alerts.stale_tasks` returns full `TaskSummary` fields!).
2. Send an immediate **ACK** (`task: T-003`, `plan_revision: 2`, `lease_generation: 1`, `correlation_id: assign-t003-gen1`) before editing files.
3. Implement strictly inside `T-003` Allowed paths (`apps/api/app/modules/{planning,memory,telemetry}/{schemas,router}.py`, `planning/rhythm_service.py`, `watchdog/{schemas,service,router}.py`, `apps/api/app/scheduler.py`, `apps/api/app/core_routers.py`, `apps/api/tests/integration/test_api_and_scheduler.py`):
   - NEVER touch `main.py`, `agent_routers.py`, `modules/inbox/**`, `modules/approvals/**`, `channels/**`, `apps/web/**`, or `alembic/**`.
   - Keep `INV-5` (`test_module_boundaries.py`) 100% green — use `PlanningService`, `MemoryService`, `TelemetryService`, `WatchdogService`, and expose the clean Wave 2 hook seams (`set_pending_approvals_provider`, `register_maintenance_job`, `set_rhythm_notifier`) for `T-004`!
   - Wire CORS allowlist cleanly in `core_routers.py` + `require_bearer_auth` on all protected endpoints (`/dashboard`, `/tasks`, `/context-items`, `/rhythm/preview`, `/telemetry/summary`, `/telemetry/traces`, `/watchdog/sessions`).
   - Register APScheduler (`AsyncIOScheduler(timezone="Asia/Ho_Chi_Minh")`) for `08:00` Morning Briefing and `21:30` Evening Wrap-up in `core_routers.register_core_lifespan`.
4. Under PO's token-saving QA cadence, self-test VERY thoroughly inside `corbenix-api` (`docker compose exec -T api pytest tests/unit tests/integration/test_api_and_scheduler.py -v`), rebuild/restart `api` if needed so live `http://localhost:8000/api/v1/dashboard` serves real data, write `ops/reports/T-003-dev.md`, and send `REVIEW_READY` natively + mailbox to Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`).

## References / evidence
- `ops/tasks/T-003.md`
- `apps/web/src/types/corbenix.ts`
- `docs/SPEC.md`
- `ops/reports/T-002-review.md`

## Blockers / next step / ACK requested
Immediate `ACK` (`correlation_id: assign-t003-gen1`), then implement & self-test `T-003` thoroughly and send `REVIEW_READY`.
