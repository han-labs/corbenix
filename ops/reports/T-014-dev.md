# Task report — T-014 — DEV1
- Plan revision / contract version: `Phase 2 rev 1` / `2.0`
- Lease generation / worker ID: `1` / `bce67950-0c3e-4f68-9e08-826004f1ea6d` (DEV1, Gemini 4 Hydrogen XHigh)
- Branch / base commit: `feat/phase2-watcher-mcp` (`ba81c97` + scoped `T-014` working-tree changes)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Streamable HTTP MCP Server (`POST /api/v1/mcp`, `GET /api/v1/mcp/tools`) | Bearer auth (`401`), JSON-RPC 2.0 `initialize` (`2025-03-26`), `notifications/initialized` (`202`), `ping` (`{}`), `tools/list`, `tools/call`, `-32601`/`-32602`/`-32700`, plus `/api/v1/mcp/tools`. | Implemented `CorbenixMcpServer` in [server.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/mcp/server.py) and mounted `mcp_router` in [agent_routers.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/agent_routers.py). All auth, RPC, error code, and live HTTP checks passed. | PASS | [test_mcp_server_client.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_mcp_server_client.py#L75-L143) |
| AC-2 — Read/Auto tools (`list_tier1_tasks`, `search_context`, `get_task_detail`, `report_agent_progress`) | Return live DB Tier 1 workspace + alerts, Hybrid Search (`FTS + pgvector + RRF`), task + Context Pack, and pluggable `set_progress_reporter` hook (`standby_unwired` when unset). | Implemented cleanly via public services (`PlanningService`, `MemoryService`, `planning.router.get_task`, `AgentConfigService`, `TelemetryService`) and `set_progress_reporter` hook. Live HTTP verified `list_tier1_tasks` (`open_total=7`) and `search_context` (`matched_by=["fts", "vector"]`). | PASS | [test_mcp_server_client.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_mcp_server_client.py#L148-L355) |
| AC-3 — HITL-only write gate (`propose_task_update`) | NEVER directly modifies/deletes `tasks`; creates `PendingApproval` (`status="pending"`, 24h expiry), invokes notifier hook, and executes only after explicit HITL approval. | Implemented `_tool_propose_task_update` using `ApprovalService` + `_mcp_approval_notifier`, plus `mcp-*` approval resolution support in `agent_routers._resume_approval_graph`. Verified DB `Task` untouched prior to approval & updated only after `/approvals/{id}/resolve` (`approved`). | PASS | [test_mcp_server_client.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_mcp_server_client.py#L228-L315), [agent_routers.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/agent_routers.py#L46-L88) |
| AC-4 — Default-deny `PermissionPolicy` & External Client Registry | `read` -> `auto`, `write`/unlisted unknown -> `ask`; blocks unapproved external write calls before HTTP; validates `http(s)` URLs; never leaks header secrets; handles missing file -> `[]`. | Implemented [policy.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/mcp/policy.py) and [client_registry.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/mcp/client_registry.py) + [mcp_servers.json](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/mcp_servers.json). Unit & mocked transport integration tests verified 0 network calls on unapproved write/unknown tools and full Bearer secret redaction. | PASS | [test_mcp_policy.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_mcp_policy.py), [test_mcp_server_client.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_mcp_server_client.py#L358-L458) |
| AC-5 — `GET /api/v1/mcp/servers`, `POST /api/v1/mcp/servers/{id}/ping` & `stdio_bridge.py` | REST registry discovery, mocked + live server ping (`ok: false` when disabled, `404` unknown), and CLI `stdio_bridge.py` (`python -m app.modules.mcp.stdio_bridge`). | Implemented [router.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/mcp/router.py) and [stdio_bridge.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/mcp/stdio_bridge.py). Verified via unit `StringIO`/`MockTransport` tests, live HTTP on `:8000`, and live `stdio_bridge` pipe inside `corbenix-api`. | PASS | [test_mcp_policy.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_mcp_policy.py#L148-L194), Commands table |
| AC-6 — `INV-5` Boundaries, Full Pytest & Rebuilt Healthy Container | `test_module_boundaries.py` & full pytest pass (`0` failures); `corbenix-api` rebuilt & healthy; zero edits outside `allowed_scope`. | `test_module_boundaries.py` PASS (`0` cross-module `models`/`repository` imports); full suite passed `109 passed, 1 skipped`; `corbenix-api` rebuilt & healthy on `:8000`; `git status` confirms DEV1 edits strictly inside `allowed_scope`. | PASS | Commands table below |

## Changes / files
- Added Corbenix MCP module (`INV-5` compliant):
  - `apps/api/app/modules/mcp/__init__.py`
  - `apps/api/app/modules/mcp/schemas.py`
  - `apps/api/app/modules/mcp/policy.py`
  - `apps/api/app/modules/mcp/client_registry.py`
  - `apps/api/app/modules/mcp/server.py`
  - `apps/api/app/modules/mcp/router.py`
  - `apps/api/app/modules/mcp/stdio_bridge.py`
  - `apps/api/app/modules/mcp/default_mcp_servers.json` (runtime container fallback when `docker-compose.yml` does not mount root `mcp_servers.json`)
- Added external MCP registry seed:
  - `apps/api/mcp_servers.json`
- Mounted MCP router, notifier & `mcp-*` HITL resume handling:
  - `apps/api/app/agent_routers.py`
- Added unit & integration tests:
  - `apps/api/tests/unit/test_mcp_policy.py`
  - `apps/api/tests/integration/test_mcp_server_client.py`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose up -d --build api` | Host -> Docker | 0 | PASS | Built image `corbenix-api`; recreated and started `corbenix-api` healthy on `:8000` |
| `docker compose exec -T api pytest tests/unit/test_module_boundaries.py tests/unit/test_mcp_policy.py tests/integration/test_mcp_server_client.py -v -p no:cacheprovider` | Docker `corbenix-api` | 0 | PASS | `13 passed, 1 warning in 2.74s` |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` (post-rebuild) | Docker `corbenix-api` | 0 | PASS | `109 passed, 1 skipped, 1 warning in 19.62s` (`test_live_golden_dataset_evals` skipped intentionally without `CORBENIX_RUN_LIVE_EVALS`) |
| Live HTTP verification on `http://localhost:8000` (`/api/v1/health`, `/api/v1/mcp/tools`, `/api/v1/mcp/servers`, `/api/v1/mcp/servers/local-docs-mcp/ping`, `POST /api/v1/mcp` `initialize` / `list_tier1_tasks` / `search_context`) | Host -> `localhost:8000` | 0 | PASS | All HTTP `200`; `tools` returned 5 tools (`propose_task_update:ask`, 4 `:auto`); `list_tier1_tasks` returned `open_total=7`; `search_context("Corbenix")` returned 1 real seeded item (`matched_by=["fts", "vector"]`) |
| Live `stdio_bridge` pipe (`python -m app.modules.mcp.stdio_bridge --url http://127.0.0.1:8000/api/v1/mcp`) | Docker `corbenix-api` | 0 | PASS | Returned `{"jsonrpc": "2.0", "id": 7, "result": {}}` cleanly on stdout |

## Findings (BUG-ID, severity, repro, expected/actual)
- Self-caught during `test_client_registry_config_validation_missing_file_and_no_secret_leak`: if `headers_env` contains `"Bearer <secret>"` and a transport failure message only echoes `<secret>`, naive exact replacement would miss `<secret>`. Updated `_build_outbound_headers` to register both the full header value and bare Bearer token suffix for redaction, and ensured HTTP transport error wrapping reports `type(exc).__name__` rather than raw exception strings.
- Packaging note: `docker-compose.yml` mounts `./apps/api/app:/app/app` and `apps/api/Dockerfile` copies `app/`, `alembic/`, `tests/` without `./apps/api/mcp_servers.json`. Included `default_mcp_servers.json` under `app/modules/mcp/` strictly as fallback when `CORBENIX_MCP_SERVERS_PATH` is unset and `/app/mcp_servers.json` is absent (explicit `CORBENIX_MCP_SERVERS_PATH` pointing to a missing file still returns `[]` cleanly). Coordinator may optionally mount/COPY `apps/api/mcp_servers.json` in `T-017` if runtime container edits to root `mcp_servers.json` are desired without rebuilding.

## Limitations / risk / unresolved items
- `test_live_golden_dataset_evals` skipped intentionally (`CORBENIX_RUN_LIVE_EVALS` unset).
- Shared working tree also shows DEV2 `T-015` changes under `apps/api/app/modules/watchdog/**`, `apps/api/app/core_routers.py`, `tests/*watchdog*`; untouched by DEV1.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) to audit `T-014` alongside DEV2 `T-015` and proceed to Wave P2-2 (`T-016` Frontend Live Control Tower + `T-017` Integration Wiring where `mcp.set_progress_reporter` connects to `WatchdogService.record_event`).
