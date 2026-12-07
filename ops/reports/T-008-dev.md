# Task report — T-008 — DEV1
- Plan revision / contract version: `4` / `1.1` (`lease_generation: 1`, worker `bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / commit or diff reference: `feat/phase1-corbenix-core` (base `89822e0`, uncommitted `T-008` changes strictly inside `apps/api/**`)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T008-01 (`Contract v1.1`) | `alembic upgrade head && alembic check` cleanly applies `0002_trello_and_agent_config.py`; `POST`/`PATCH` task with `status="in_progress"` & `"done"` persists cleanly; `tier1_pinned_at` clears when moving to `done` | `0002` upgraded cleanly; `alembic check` reports `No new upgrade operations detected.`; `in_progress` ranks in `tier1`/`tier2`/`alerts.open_total` & `done` clears `tier1_pinned_at` | PASS | `test_trello_in_progress_status_and_done_clears_pin` + live `corbenix-api` HTTP check |
| AC-T008-02 (`Contract v1.1`) | `GET/PUT /api/v1/agent-config` persists primary + ordered backup providers + behavior/schedule/budget settings, masks keys on every response, preserves omitted keys, `POST /test-connection` works, and `LLMRouter` fails over to first healthy enabled backup | Stored secrets encrypted (`enc:v1:...` derived from `CORBENIX_API_TOKEN`); masked previews (`AIza••••9xQ`); omitted keys preserved; `""` clears; failover skips disabled backup & routes across ordered backups with telemetry | PASS | `test_agent_config_persistence_masking_preservation_and_test_connection`, `test_runtime_backup_failover_and_per_record_trace_tokens` + live HTTP check |
| AC-T008-03 (`WBR-01` & Telemetry) | `GET /api/v1/telemetry/traces` returns per-record `tokens_in` & `tokens_out` (`None` when no LLM call); `WBR-01` rejects `javascript:`, `data:`, `file:` URLs with `422` | Per-record `tokens_in`/`tokens_out` matched from `llm_usage_logs` (`(trace_id, provider, model)` + `trace_id` fallback, `None` when absent); unsafe URL schemes rejected `422` on `ContextItemCreateRequest` and `ValidationError` on `ExtractedContextItem` | PASS | `test_runtime_backup_failover_and_per_record_trace_tokens`, `test_wbr01_rejects_unsafe_source_urls`, `test_wbr01_allows_http_and_https_urls` |
| AC-T008-04 (Full Regression & Live) | `pytest tests/unit tests/integration tests/evals -q` passes exit 0 (incl. `INV-5`), live `corbenix-api` restarted healthy, disposable rows cleaned | `83 passed, 1 skipped` (live eval test) exit `0`, `corbenix-api` restarted healthy (`{"status":"ok","db":"ok","pgvector":true}`), live v1.1 HTTP check `LIVE_T008_OK` & `CLEANUP_OK` | PASS | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q` |

## Changes / files (`apps/api/**` ONLY — zero overlap with `apps/web/**`)
- `apps/api/alembic/versions/0002_trello_and_agent_config.py`, `apps/api/alembic/env.py` (added `agent_config.models` import for `alembic check`)
- `apps/api/app/modules/agent_config/{__init__,models,schemas,repository,service,router}.py`
- `apps/api/app/modules/planning/{models,schemas,sql_engine,service,router}.py`
- `apps/api/app/modules/memory/schemas.py`, `apps/api/app/modules/inbox/schemas.py` (`WBR-01` shared `validate_http_url`)
- `apps/api/app/modules/telemetry/{schemas,router}.py`
- `apps/api/app/core/llm_router.py` (`OpenAICompatibleProvider`, `ProviderSpec`, `RuntimeLLMConfig`, `from_runtime_config`, ordered multi-backup failover, `max_retries`, `custom_instructions`)
- `apps/api/app/agent_routers.py`, `apps/api/app/main.py`, `apps/api/tests/conftest.py`
- `apps/api/tests/integration/test_agent_config_and_trello.py`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose exec -T api alembic upgrade head` | `corbenix-api` + `corbenix-postgres` | `0` | PASS | Applied `0001_initial_schema -> 0002_trello_and_agent_config` |
| `docker compose exec -T api alembic check` (post-final edit) | `corbenix-api` + `corbenix-postgres` | `0` | PASS | `No new upgrade operations detected.` |
| `docker compose restart api` + live HTTP checks (`/health`, `/agent-config`, `/test-connection`, `/tasks` `in_progress -> done`, `/telemetry/traces`, `/context-items` `javascript:` 422) + DB cleanup | Live `corbenix-api` (`:8000`) | `0` | PASS | `HEALTH: ok`, `LIVE_T008_OK`, `CLEANUP_OK` |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` (post-final edit) | `corbenix-api` + `corbenix-postgres` | `0` | PASS (`83 passed, 1 skipped in 14.41s`) | Covers `test_module_boundaries.py`, `test_health_and_schema.py`, `test_planning_memory_telemetry.py`, `test_api_and_scheduler.py`, `test_inbox_hitl_telegram.py`, `test_agent_config_and_trello.py`, `test_evals.py` |

## Limitations / risk / unresolved items
- **Live external provider pings (`Gemini`/`Groq`/`OpenRouter`):** `NOT_RUN` against real external servers (API keys unset in `.env`); verified via `StubProvider` + `httpx.MockTransport` failover & connection-test cases.
- **Note on `inbox/graph.py` & `scheduler.py`:** Persisted `AgentConfig` settings (`overload_threshold`, `stale_days_threshold`, `monthly_budget_usd`, `RuntimeLLMConfig` for Context Packs) are live in `planning/router.py` and `telemetry/router.py`; dynamic APScheduler cron rescheduling on `morning_briefing_time`/`evening_wrapup_time` edit & `InboxGraph` runtime config wiring were left outside `T-008` allowed file scope (`scheduler.py` / `inbox/graph.py` untouched).
- **Contract check:** Verified all field names in `apps/web/src/types/corbenix.ts` match Contract v1.1 verbatim; browser E2E handled by DEV2 `T-009`.

## Remaining work / next owner
- Coordinator audit & integration with DEV2 `T-009` (`apps/web/**`) for PO live review. DEV1 does NOT mark `T-008` DONE.
