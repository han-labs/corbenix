# Task report — T-012 — DEV1
- Plan revision / contract version: `1` (`T-012.md`) / `1.3`
- Lease generation / owner: `1` / `DEV1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / commit or diff reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase1-corbenix-core` (base `1b5fd53` + scoped `T-012` working-tree changes)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Migration `0004_agent_integrations_and_digest_3d` | Add `telegram_enabled`, `telegram_bot_token_encrypted`, `telegram_chat_id`, `tool_integrations` JSONB to `agent_configs`; `alembic upgrade head && alembic check` exits `0`. | Added 4 columns in [0004_agent_integrations_and_digest_3d.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/alembic/versions/0004_agent_integrations_and_digest_3d.py) (revision ID `0004_agent_integ_digest_3d`, `<=32` chars for `alembic_version`) and [agent_config/models.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/agent_config/models.py). `alembic upgrade head` & `alembic check` exited `0`. | PASS | [0004_agent_integrations_and_digest_3d.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/alembic/versions/0004_agent_integrations_and_digest_3d.py) |
| AC-2 — `GET/PUT /api/v1/agent-config` Telegram & Tool Integrations | Encrypted + masked `telegram_bot_token`, preserve on `null`/omit, clear on `""`, `.env` seeding (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_CHAT_ID`/`TELEGRAM_ALLOWED_USER_ID`), 5 seeded default `tool_integrations` with `WBR-01` URL validation. | Implemented `ToolIntegrationItem` + extended `AgentConfigResponse`/`AgentConfigUpdateRequest` in [agent_config/schemas.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/agent_config/schemas.py), [agent_config/service.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/agent_config/service.py), and [config.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/config.py); auto-populates 5 defaults when empty and validates `http(s)` `endpoint_url`. | PASS | [test_wave6_integrations.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_wave6_integrations.py#L62-L194) |
| AC-3 — `POST /api/v1/agent-config/test-telegram` | Handles missing token, mocked `getMe` `ok=true` (`bot_username`), and mocked HTTP/network failures without ever leaking raw bot token. | Added `TelegramTestRequest`/`TelegramTestResponse` + route in [agent_config/router.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/agent_config/router.py#L73-L81) and `test_telegram` in [agent_config/service.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/agent_config/service.py#L752-L833) using safe error formatting + `_redact_secret`. | PASS | [test_wave6_integrations.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_wave6_integrations.py#L199-L269) |
| AC-4 — `GET /api/v1/telemetry/ai-surfaces` | Returns all 6 AI surfaces (`quick_capture`, `voice_stt`, `semantic_search`, `digest_curator`, `daily_rhythm`, `sandbox_agent`) computed from live `AgentConfig` + real monthly DB telemetry. | Added `AiSurfaceItemSchema`/`AiSurfacesResponseSchema` in [telemetry/schemas.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/telemetry/schemas.py#L68-L89) and `/ai-surfaces` endpoint in [telemetry/router.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/telemetry/router.py#L271-L541) respecting `INV-5` and avoiding multi-span cost double-counting. | PASS | [test_wave6_integrations.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_wave6_integrations.py#L274-L420) |
| AC-5 — Digest 3-day retention + crisp 4-item seed | `DIGEST_RETENTION_DAYS = 3` enforced in `get_feed()`, daily purge (`published_date < today_vn - 2d`), unit tests (`tests/unit/test_digest.py`), and 4 concise articles in `scripts/seed_demo.py`. | Updated [digest/service.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/digest/service.py), created [test_digest.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_digest.py), updated [test_digest_and_wave5.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/integration/test_digest_and_wave5.py), and tightened [seed_demo.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/scripts/seed_demo.py) to 4 concise articles (2 today, 1 `-1d`, 1 `-2d`; 1 saved). | PASS | [test_digest.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_digest.py), [seed_demo.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/scripts/seed_demo.py) |
| AC-6 — Full pytest + rebuild `corbenix-api` + seed `--reset` + scope hygiene | Full `pytest` passes, `corbenix-api` rebuilt & healthy, `seed_demo.py --reset` exits `0`, zero edits in `apps/web/**`. | Rebuilt `corbenix-api`; `pytest` passed `91 passed, 1 skipped` (live eval skipped intentionally); `seed_demo.py --reset` & live HTTP checks passed `200`; `git status` confirms zero edits in `apps/web/**`. | PASS | Commands table below |

## Changes / files
- Migration & config:
  - `apps/api/alembic/versions/0004_agent_integrations_and_digest_3d.py`
  - `apps/api/app/config.py`
- AgentConfig (`telegram_*`, `tool_integrations`, `/test-telegram`):
  - `apps/api/app/modules/agent_config/models.py`
  - `apps/api/app/modules/agent_config/schemas.py`
  - `apps/api/app/modules/agent_config/service.py`
  - `apps/api/app/modules/agent_config/router.py`
- Telemetry (`/api/v1/telemetry/ai-surfaces`):
  - `apps/api/app/modules/telemetry/schemas.py`
  - `apps/api/app/modules/telemetry/router.py`
- Digest 3-day retention:
  - `apps/api/app/modules/digest/service.py`
  - `apps/api/app/modules/digest/repository.py`
  - `apps/api/app/modules/digest/router.py`
- Demo seed & tests:
  - `scripts/seed_demo.py`
  - `apps/api/tests/unit/test_digest.py`
  - `apps/api/tests/integration/test_digest_and_wave5.py`
  - `apps/api/tests/integration/test_wave6_integrations.py`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose exec -T api alembic upgrade head` & `alembic check` & `alembic current` | Docker `corbenix-api` | 0 | PASS | Upgraded `0003_digest_reader_and_saved -> 0004_agent_integ_digest_3d (head)`; `No new upgrade operations detected.` |
| `docker compose up -d --build api` | Host -> Docker | 0 | PASS | Built image `corbenix-api`; recreated and started `corbenix-api` healthy on `:8000` |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -v -p no:cacheprovider` | Docker `corbenix-api` | 0 | PASS | `91 passed, 1 skipped, 1 warning in 16.41s` (`test_live_golden_dataset_evals` skipped intentionally without `CORBENIX_RUN_LIVE_EVALS`) |
| `docker compose exec -T api alembic check` (post-rebuild) | Docker `corbenix-api` | 0 | PASS | `No new upgrade operations detected.` |
| `python scripts/seed_demo.py --reset` & `python scripts/seed_demo.py` | Host -> `localhost:8000` | 0 | PASS | Seeded `Open tasks: 7`, `Overload days: 1`, `Pending approvals: 1`, `Curated Daily Tech Digest items: 4 (1 saved, 3-day window)`; second run idempotent |
| Live HTTP verification (`/api/v1/health`, `/api/v1/agent-config`, `/api/v1/agent-config/test-telegram`, `/api/v1/telemetry/ai-surfaces`, `/api/v1/digest`, `/api/v1/digest?saved_only=true`) | Host -> `localhost:8000` | 0 | PASS | All HTTP `200`; `/ai-surfaces` returned 6 real surfaces (`quick_capture`: 2 calls, `semantic_search`: 6 calls); `/digest` returned `retention_days=3`, `today_items=2`, `avail_dates=['2026-12-06', '2026-12-05', '2026-12-04']`, `saved_count=1` |
| `python -m py_compile scripts/seed_demo.py` & `git status --short` | Host | 0 | PASS | Syntax OK; DEV1 edits strictly within `apps/api/**`, `scripts/seed_demo.py`, and `ops/reports/T-012-dev.md` |

## Findings (BUG-ID, severity, repro, expected/actual)
- Self-caught during `alembic upgrade head`: initial revision identifier `0004_agent_integrations_and_digest_3d` was 37 chars and hit PostgreSQL `StringDataRightTruncationError` on `alembic_version.version_num` (`VARCHAR(32)`). Kept migration filename `0004_agent_integrations_and_digest_3d.py` and shortened internal `revision` string to `0004_agent_integ_digest_3d` (26 chars <= 32), after which upgrade + `alembic check` passed cleanly.
- Verified and avoided off-by-one window bug in `DigestService`: aligned both `get_feed` (`min_date = today_vn - timedelta(days=window_days - 1)`) and `purge_expired_unsaved` (`cutoff_date = today_vn - timedelta(days=window_days - 1)`) so `DIGEST_RETENTION_DAYS = 3` cleanly yields strictly 3 calendar days (`today`, `-1d`, `-2d`) and purges `-3d` and older unsaved items.

## Limitations / risk / unresolved items
- `test_live_golden_dataset_evals` skipped intentionally (`CORBENIX_RUN_LIVE_EVALS` unset).
- Shared working tree also includes DEV2 `T-013` modifications under `apps/web/**`; untouched by DEV1.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) to audit `T-012` alongside `T-013` (`apps/web/**`) and coordinate final PO verification.
