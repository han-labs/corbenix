# Task report — T-017 — DEV1
- Plan revision / contract version: `Phase 2 rev 1` / `2.0`
- Lease generation / worker ID: `1` / `bce67950-0c3e-4f68-9e08-826004f1ea6d` (DEV1, Gemini 4 Hydrogen XHigh)
- Branch / base commit: `feat/phase2-watcher-mcp` (`7ecac63` + scoped `T-017` working-tree changes)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Telegram Watchdog Alert + `agent_routers.py` wiring (`INV-5` compliant) | `send_watchdog_alert` on `CorbenixTelegramBot` (observe-only, fail-safe); `agent_routers.py` wires `set_progress_reporter` -> `WatchdogService.record_event` and `core_routers.set_watchdog_notifier` -> `bot.send_watchdog_alert`; `test_module_boundaries.py` PASS. | Implemented `send_watchdog_alert` + `_resolve_alert_chat_id` in [telegram_bot.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/channels/telegram_bot.py#L148-L185), `_report_mcp_agent_progress` + wiring in [agent_routers.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/agent_routers.py#L121-L218). `test_module_boundaries.py` passed (`0` violations). | PASS | [telegram_bot.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/channels/telegram_bot.py#L148-L185), [agent_routers.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/agent_routers.py#L121-L218) |
| AC-2 — Docker packaging & mount for `mcp_servers.json` | Copy `mcp_servers.json` in `apps/api/Dockerfile` and bind-mount `:ro` in `docker-compose.yml`; `GET /api/v1/mcp/servers` reports `/app/mcp_servers.json`. | Updated [Dockerfile](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/Dockerfile) (`COPY mcp_servers.json ./`) and [docker-compose.yml](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/docker-compose.yml#L54) (`./apps/api/mcp_servers.json:/app/mcp_servers.json:ro`). Verified live `/api/v1/mcp/servers` returned `config=/app/mcp_servers.json`. | PASS | [Dockerfile](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/Dockerfile), [docker-compose.yml](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/docker-compose.yml#L50-L56) |
| AC-3 — E2E integration tests + full pytest suite | `test_phase2_e2e.py` covers MCP->Watchdog->WS->Telegram dedup, MCP HITL `propose_task_update`->approve->task update, and `search_context` + external write guard; full pytest passes (`0` failures). | Created [test_phase2_e2e.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_phase2_e2e.py) (3 E2E tests). Full suite passed `112 passed, 1 skipped` (`test_live_golden_dataset_evals` skipped intentionally). | PASS | [test_phase2_e2e.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_phase2_e2e.py) |
| AC-4 — Rebuilt healthy API + `scripts/verify_phase2.ps1` | `corbenix-api` rebuilt & healthy on `:8000`; `verify_phase2.ps1` passes Watcher RSS `<30 MB`, live `hook_bridge.py` -> API -> cleanup, live MCP RPC, and total Docker RSS `<= 1.2 GB`. | Rebuilt & restarted `corbenix-api`; `verify_phase2.ps1` passed exit `0` (`Watcher RSS = 20.3 MB`, live hook dismissed cleanly, live MCP `5 tools` / `open_total=7`, total Docker RSS `= 201.76 MiB`). | PASS | [verify_phase2.ps1](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/scripts/verify_phase2.ps1), Commands table |

## Changes / files
- Added observe-only fail-safe Watchdog alert method:
  - `apps/api/app/channels/telegram_bot.py` (`_resolve_alert_chat_id`, `send_watchdog_alert`)
- Wired MCP progress reporter & Telegram Watchdog notifier hooks at composition root:
  - `apps/api/app/agent_routers.py` (`_report_mcp_agent_progress`, `set_progress_reporter`, `core_routers.set_watchdog_notifier`)
- Packaged & mounted `mcp_servers.json` for Docker runtime:
  - `apps/api/Dockerfile`
  - `docker-compose.yml`
- Added Phase 2 E2E test suite & live host verification script:
  - `apps/api/tests/integration/test_phase2_e2e.py`
  - `scripts/verify_phase2.ps1`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose up -d --build api` | Host -> Docker | 0 | PASS | Built image (`COPY mcp_servers.json ./`), recreated & started `corbenix-api` healthy on `:8000` |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | Docker `corbenix-api` | 0 | PASS | `112 passed, 1 skipped, 1 warning in 20.29s` (`test_module_boundaries.py` + `test_phase2_e2e.py` all pass; `test_live_golden_dataset_evals` skipped intentionally without `CORBENIX_RUN_LIVE_EVALS`) |
| `powershell -ExecutionPolicy Bypass -File scripts/verify_phase2.ps1` | Host -> `localhost:8000` & Docker | 0 | PASS | `[1/4] Watcher RSS = 20.3 MB (< 30 MB)`; `[2/4] hook_bridge --strict -> active (waiting_approval) -> dismissed`; `[3/4] MCP ready (5 tools, config=/app/mcp_servers.json, open_total=7)`; `[4/4] Docker RSS: postgres 75.55 MiB + api 108.00 MiB + web 18.21 MiB = 201.76 MiB (<= 1228.8 MiB)` |
| `docker compose exec -T api alembic check` | Docker `corbenix-api` | 0 | PASS | `No new upgrade operations detected.` |
| `git status --short` | Host | 0 | PASS | DEV1 edits strictly inside `T-017` `allowed_scope` (no `apps/web/**`, `apps/watcher/**`, `docs/**`, or `watchdog/models.py` touched) |

## Findings (BUG-ID, severity, repro, expected/actual)
- Noted in `test_phase2_e2e.py`: earlier test file `test_mcp_server_client.py` explicitly calls `set_progress_reporter(None)` to test unwired behavior before cleaning up. Saved/restored `get_progress_reporter()` & `get_watchdog_notifier()` around the E2E test so the full suite runs deterministically in any order while production startup cleanly binds `_report_mcp_agent_progress` in `register()`.
- No defects found; all Wave P2-1 & Wave P2-2 integrations match Contract v2.0.

## Limitations / risk / unresolved items
- `test_live_golden_dataset_evals` skipped intentionally (`CORBENIX_RUN_LIVE_EVALS` unset).
- Shared working tree also shows DEV2 `T-016` in-progress edits under `apps/web/**`; untouched by DEV1.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) to audit `T-017` alongside DEV2 `T-016` and launch Gate `G5` Whole-Branch Review (`Reviewer`) across `feat/phase2-watcher-mcp`.
