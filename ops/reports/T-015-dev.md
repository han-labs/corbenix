# Task report — T-015 — DEV2
- Plan revision / contract version: `1` / `2.0`
- Lease generation / correlation ID: `1` / `assign-t015-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / commit or diff reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase2-watcher-mcp` (scoped `T-015` working-tree changes)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Watchdog Ingestion, Dedup & Dismiss REST API | `POST /api/v1/watchdog/events` upserts by `(user_id, session_key)`, enforces observe-only (`BR-03`), suppresses `running` and duplicate alert spam (`done`, `waiting_approval`, 300s cooldown on `error`/`stalled`), exposes fail-safe `set_watchdog_notifier(fn)`; `DELETE /api/v1/watchdog/sessions/{session_key}` deletes sessions (`404` when absent). | Implemented `schemas.py`, `service.py`, `router.py`, and `__init__.py` without altering `models.py`. Verified auth `401`, upsert, dedup, cooldown, notifier fail-safety, `404` delete, and WS broadcasts. | PASS | [schemas.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/watchdog/schemas.py), [service.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/watchdog/service.py), [test_watchdog_dedup.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_watchdog_dedup.py), [test_watchdog_ws.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_watchdog_ws.py) |
| AC-2 — Smart Stalled Detection (`8m` default / `20m` active build/test) | `sweep_stalled_sessions` flags normal `running` sessions idle >= 8m (`480s`) as `stalled`, grants 20m (`1200s`) when long build/test hints present, broadcasts WS + notifier, and runs every 60s via `watchdog_stalled_sweep` in `core_routers.py`. | Implemented `sweep_stalled_sessions` and `LONG_COMMAND_HINTS`; registered/unregistered `watchdog_stalled_sweep` in `core_routers.register_core_lifespan` alongside `set_watchdog_notifier` export. Verified 10m normal -> `stalled`, 10m long build -> `running`, 21m long build -> `stalled`, and lifespan job scheduling. | PASS | [service.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/watchdog/service.py#L226-L280), [core_routers.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/core_routers.py), [test_watchdog_ws.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_watchdog_ws.py) |
| AC-3 — Realtime Authenticated WebSocket (`WS /api/v1/watchdog/ws`) | Constant-time `?token=` / `Authorization: Bearer` validation closing unauthorized connections with `4401`, initial `snapshot` frame, `"ping"` -> `{"type":"pong"}`, live `"session_update"` / `"session_removed"` broadcasts, automatic dead-socket pruning, and zero DB pool pinning across idle WS lifetime. | Implemented `WatchdogWsManager` and split WS routing from router-level `HTTPBearer` so query-param tokens work cleanly and unauthenticated WS receives close code `4401`; verified via both Starlette `TestClient` ASGI tests and live `websockets` client against `:8000`. | PASS | [ws_manager.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/watchdog/ws_manager.py), [router.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/watchdog/router.py), [test_watchdog_ws.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_watchdog_ws.py) |
| AC-4 — Native Windows Watcher (`apps/watcher/`, stdlib-only, `< 30 MB` RSS) | Stdlib-only `hook_bridge.py`, `daemon.py` (sleep/wake clock-jump resilient + dead PID -> `error` + long-command `20m` + client dedup + rotating `2MBx3` logs), `install_windows.ps1` (non-Admin logon task), `README.md`, and `tests/test_watcher.py` asserting RSS `< 30 MB`. | Built shared `_common.py` (with x64 Win32 `K32GetProcessMemoryInfo` / `OpenProcess` explicit `ctypes` signatures + path traversal cleanup in `sanitize_session_key`), `hook_bridge.py`, `daemon.py`, `install_windows.ps1`, `README.md`, and 6-test suite. Measured real host Windows RSS = `20.12 MB` (`21098496` bytes < 30 MB); verified AST zero third-party imports, sleep/wake clock jumps (both S3 & Modern Standby), fail-open exit `0` offline, and live `hook_bridge.py` -> `:8000` E2E. | PASS | [_common.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/watcher/_common.py), [hook_bridge.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/watcher/hook_bridge.py), [daemon.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/watcher/daemon.py), [install_windows.ps1](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/watcher/install_windows.ps1), [README.md](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/watcher/README.md), [test_watcher.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/watcher/tests/test_watcher.py) |
| AC-5 — Alembic Drift-Free, Full Backend Pytest, API Rebuild & Strict Scope | `models.py` untouched; `alembic check` exits `0`; full backend pytest passes; `corbenix-api` rebuilt & healthy; zero edits outside `allowed_scope`. | `alembic check` exited `0`; full `pytest` passed (`109 passed, 1 skipped` live eval); targeted Watchdog suite passed `9 passed` (`0.65s`) on rebuilt `corbenix-api`; `git status --short` confirms zero edits in `modules/mcp/**`, `agent_routers.py`, `apps/web/**`, `models.py`, or `docs/**`. | PASS | Commands table below |

## Changes / files
All edits strictly scoped within `T-015` allowed paths:
- Backend Watchdog & Scheduler (`apps/api/`):
  - `apps/api/app/modules/watchdog/__init__.py`
  - `apps/api/app/modules/watchdog/schemas.py`
  - `apps/api/app/modules/watchdog/ws_manager.py` (new)
  - `apps/api/app/modules/watchdog/service.py`
  - `apps/api/app/modules/watchdog/router.py`
  - `apps/api/app/core_routers.py`
  - `apps/api/tests/unit/test_watchdog_dedup.py` (new)
  - `apps/api/tests/integration/test_watchdog_ws.py` (new)
- Native Windows Watcher (`apps/watcher/`, all new):
  - `apps/watcher/__init__.py`
  - `apps/watcher/_common.py`
  - `apps/watcher/hook_bridge.py`
  - `apps/watcher/daemon.py`
  - `apps/watcher/install_windows.ps1`
  - `apps/watcher/README.md`
  - `apps/watcher/tests/test_watcher.py`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `python -m unittest apps/watcher/tests/test_watcher.py -v` | Host Windows (`Python 3.10`) | 0 | PASS | `Ran 6 tests in 0.349s` (`OK`: stdlib AST audit, `<30MB` RSS, Codex/Antigravity normalization, offline fail-open + traversal sanitization, S3/S0ix sleep-wake suppression, dead PID & dedup) |
| `python apps/watcher/daemon.py --health-check` | Host Windows (`Python 3.10`) | 0 | PASS | `{"ok": true, "rss_bytes": 21098496, "rss_mb": 20.12, "budget_mb": 30.0}` |
| PowerShell `[System.Management.Automation.Language.Parser]::ParseFile` on `install_windows.ps1` | Host Windows | 0 | PASS | `PS1_SYNTAX_OK` |
| `docker compose exec -T api alembic check` | Docker `corbenix-api` | 0 | PASS | `No new upgrade operations detected.` |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | Docker `corbenix-api` | 0 | PASS | `109 passed, 1 skipped, 1 warning in 17.90s` (`test_live_golden_dataset_evals` skipped cleanly) |
| `docker compose up -d --no-deps --build api` | Host -> Docker Desktop | 0 | PASS | Rebuilt `corbenix-api` image and started healthy (`LIVE_API_HEALTHY` on `:8000`) |
| Live `websockets` + `hook_bridge.py --strict` E2E (`?token=wrong` -> `4401`, `?token=<valid>` -> `snapshot` & `ping->pong`, Windows stdin JSON -> `POST /events` -> `GET /sessions` -> `DELETE /sessions/live-smoke-t015`) | Host Windows <-> Live Docker `:8000` | 0 | PASS | `LIVE_WS_AUTH_AND_PING_OK phase2_standby`, `LIVE_GET_MODE=active SESSIONS=live-smoke-t015`, `LIVE_DELETE=True KEY=live-smoke-t015` |
| `docker compose exec -T api pytest tests/unit/test_watchdog_dedup.py tests/integration/test_watchdog_ws.py -q -p no:cacheprovider` | Live rebuilt `corbenix-api` | 0 | PASS | `9 passed, 1 warning in 0.65s` |

## Limitations / notes
- `apps/watcher/install_windows.ps1` syntax was validated via PowerShell AST parser without registering a permanent Scheduled Task on the PO's desktop (`install_windows.ps1` remains optional & non-intrusive until PO runs it).
- `daemon.py --health-check` RSS (`20.12 MB`) was measured with Windows `K32GetProcessMemoryInfo` (`WorkingSetSize`) after fixing 64-bit Win32 `ctypes` `HANDLE` pointer signatures caught on the first host test run.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for Wave P2-W1 integration review alongside DEV1 (`T-014`) and unlocking Wave P2-W2 (`T-016` Frontend WebSocket + MCP UI & `T-017` wiring).
