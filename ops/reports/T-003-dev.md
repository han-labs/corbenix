# Task report — T-003 — DEV2
- Plan revision / contract version: `2` / `1.0`
- Lease generation / worker ID: `1` / `5e8459d6-d4cd-47c1-9118-dd597fd0da62`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / commit or diff reference: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` | base `f665515` (strictly inside `T-003` Allowed paths; zero overlap with `T-004` in `modules/{inbox,approvals}`, `channels/`, `agent_routers.py`)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T003-01 (`REQ-014`) | Missing/wrong Bearer token on `/api/v1/dashboard`, `/tasks`, `/context-items`, `/rhythm/preview`, `/telemetry/*`, `/watchdog/sessions` returns HTTP `401`; valid `CORBENIX_API_TOKEN` + allowed CORS origin succeeds; `/api/v1/health` stays public | All 12 protected endpoint/method checks returned `401` on missing/wrong Bearer tokens; allowed origin `http://localhost:5173` received `access-control-allow-origin` on `OPTIONS` & `GET`; disallowed `https://evil.example` received no CORS header; verified both in pytest and live against `:8000` | PASS | `test_auth_401_and_cors_allowlist` (`task-496`), live `Invoke-RestMethod` (`UNAUTH_STATUS=401`) |
| AC-T003-02 (`REQ-008`) | Manual CRUD (`POST/GET/PATCH/DELETE /api/v1/tasks`), `/api/v1/context-items`, and `GET /api/v1/dashboard` persist in live Postgres, match `apps/web/src/types/corbenix.ts` verbatim (incl. `ADV-T002-01` full `TaskSummary` on `alerts.stale_tasks` + `watchdog: {mode: "phase2_standby", sessions: []}`), and return `422` on invalid input | Verified CRUD persistence, `due_at: null` clearing, `tier1_pinned` toggle, Vietnamese diacritic-insensitive hybrid context search + noise exclusion, `422`/`404` boundary handling, `set_pending_approvals_provider` hook, and full `ADV-T002-01` ORM hydration on `stale_tasks` & `overload_days.task_titles`. Also verified live in real browser (`http://localhost:5173` <-> `:8000` <-> Postgres) across reload | PASS | `test_tasks_crud_memory_hybrid_dashboard_and_adv_t002_01` (`task-496`), live browser `696f15c2-98c3-4b3d-acb2-3448f9b65237` |
| AC-T003-03 (`REQ-010`) | `GET /api/v1/rhythm/preview?kind=morning|evening` and APScheduler in `Asia/Ho_Chi_Minh` match `08:00` & `21:30` VN and reflect deterministic SQL Tier-1, Tier-2 counts, overload/stale alerts, `completed_today`, and next-48h deadlines | Verified `morning` (`08:00`) & `evening` (`21:30`) CronTriggers in `Asia/Ho_Chi_Minh`, `48h` upcoming deadline list, `422` on invalid `kind`, `register_maintenance_job` (pre- and post-startup) + `unregister_maintenance_job`, and `set_rhythm_notifier` delivery | PASS | `test_rhythm_preview_and_apscheduler_lifespan` (`task-496`), live `GET /api/v1/rhythm/preview` |
| AC-T003-04 (`REQ-013`, `INV-5`) | `GET /api/v1/telemetry/summary?month=YYYY-MM` and `GET /api/v1/telemetry/traces?limit=50` return real aggregation from `TelemetryService` without cross-module DB imports (`test_module_boundaries.py` passes) | Verified trace & provider cost aggregation, `422` on invalid `month`, Watchdog active vs standby reporting, and `test_module_boundaries.py` `4/4` passing | PASS | `test_telemetry_summary_traces_and_watchdog_active_session` & `test_module_boundaries.py` (`task-496`), live `GET /api/v1/telemetry/summary` |

## Changes / files
- **Modified (strictly within `T-003` Allowed paths):**
  - `apps/api/app/core_routers.py` (mounts `planning`, `memory`, `telemetry`, `watchdog` routers; manages APScheduler lifespan; re-exports `set_pending_approvals_provider` and `set_rhythm_notifier` hooks for `T-004`)
- **Added (`T-003` exclusive scope):**
  - `apps/api/app/scheduler.py` (`AsyncIOScheduler(timezone="Asia/Ho_Chi_Minh")` with `08:00` & `21:30` Daily Rhythm jobs, `register_maintenance_job`, `unregister_maintenance_job`, `set_rhythm_notifier`)
  - `apps/api/app/modules/planning/{schemas,rhythm_service,router}.py`
  - `apps/api/app/modules/memory/{schemas,router}.py`
  - `apps/api/app/modules/telemetry/{schemas,router}.py`
  - `apps/api/app/modules/watchdog/{schemas,service,router}.py`
  - `apps/api/tests/integration/test_api_and_scheduler.py`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose exec -T api pytest tests/unit tests/integration/test_api_and_scheduler.py -v` | Docker `corbenix-api` (`python:3.12.16`) + live Postgres | 0 | PASS | **`65 passed, 1 warning in 4.04s`** (`task-496`) |
| `docker compose restart api` + live `Invoke-RestMethod` checks (`/health`, `/dashboard` unauth & Bearer, `/rhythm/preview`, `/telemetry/summary`) | Host -> Docker `corbenix-api` (`:8000`) | 0 | PASS | `corbenix-api` healthy; unauth `401`; Bearer endpoints `200` with Contract v1.0 JSON |
| Postgres DB cleanliness check (`SELECT count(*)`) | Docker `corbenix-postgres` | 0 | PASS | All 7 business tables at `0` committed rows (`task-514`) |

## Findings (BUG-ID, severity, repro, expected/actual)
None unresolved. Resolved during self-test:
1. Initial `test_rhythm_preview_and_apscheduler_lifespan` had only 1 task (placed in Tier 1, leaving Tier 2 empty); expanded test fixture to 5 tasks (3 Tier 1 + 2 Tier 2) so Tier-2 area counts in Morning Briefing were genuinely verified.
2. Replaced deprecated `HTTP_422_UNPROCESSABLE_ENTITY` with `HTTP_422_UNPROCESSABLE_CONTENT` in `telemetry/router.py` so zero Starlette deprecation warnings emit from our routers.

## Limitations / risk / unresolved items
- **Pending Wave 2 `T-004` hook binding:** `pending_approvals` on `/api/v1/dashboard` defaults to `[]` until DEV1's `T-004` wires `set_pending_approvals_provider(...)` inside `agent_routers.py` (hook already tested in `test_api_and_scheduler.py` with a mock async provider).
- **Python static lint/typecheck (`ruff` / `mypy`):** `NOT_RUN` (tools not installed in `corbenix-api` container).
- **Parallel workspace note:** `ops/tasks/T-003.md`, `ops/tasks/T-004.md`, and `ops/tasks/T-00{6,7}.md` are Coordinator files left untouched by DEV2.

## Remaining work / next owner
- Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`): Direct audit of `T-003` diff & evidence under PO token-saving cadence; mark `T-003` `DONE` alongside DEV1's `T-004`, then launch Wave 3 (`T-006` DEV1 || `T-007` DEV2) + mandatory independent `G5-WBR`.

## Browser verification (live integration check against T-005 UI)
- **Host-verified `BROWSER_HOST_FACTS` (`696f15c2-98c3-4b3d-acb2-3448f9b65237`):**
  - `visited_origins: http://localhost:5173`
  - `blocked_origins: none`
  - `latest_screenshot: C:/Users/huynh/.gemini/antigravity/brain/5e8459d6-d4cd-47c1-9118-dd597fd0da62/browser_evidence/696f15c2-98c3-4b3d-acb2-3448f9b65237/final_step_22.png`
- **Observed end-to-end journey (`1440x900`):**
  - `wrong-token` -> `GET /api/v1/dashboard` returned `401` with accessible `role="alert"`.
  - `change-me-local-dev-token` -> `GET /api/v1/dashboard` returned `200` and unlocked all 4 zones.
  - Created `"Verify T-003 Live Persistence"` (`Học tập`, Pinned, First Step) -> `POST /tasks` `201` -> persisted across `page.reload()` -> `Briefing Preview` (`GET /rhythm/preview` `200`, Vietnamese briefing rendered) -> `Telemetry` tab (`GET /telemetry/summary` & `/traces` `200`, 2 real trace rows rendered) -> `Confirm Delete Task` (`DELETE /tasks/{id}` `204`) -> final `page.reload()` showed clean empty `0 / 3` state.
  - `0` uncaught console errors and `0` HTTP 5xx errors. Inspected `final_step_22.png` via `read_file`.
