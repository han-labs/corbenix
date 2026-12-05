# Task report — T-004 — DEV1
- Plan revision / contract version: `3` / `1.0` (`lease_generation: 2`, worker `bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- Actual model / effort: Gemini 4 Hydrogen (XHigh) (resumed via `QUOTA_SWITCH` after checkpoint `ops/checkpoints/T-004-dev1-quota-switch.md`)
- Workspace / branch / commit or diff reference: `feat/phase1-corbenix-core` (base `9af9d33`, uncommitted `T-004` changes strictly within allowed paths)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T004-01 (`REQ-003`, `REQ-004`) | Messy VN text (3 tasks + URL + relative dates) commits `inbox_raw` before LLM, saves all items with `raw_inbox_id` + `inbox_unreviewed=true`, 1-retry guardrail repair recovers dropped anchors, LLM outage fails open to raw-backed task, ambiguous date -> `due_at=None` | All verified against live Postgres + FastAPI (`POST /api/v1/inbox/capture`, `GET /api/v1/inbox/{raw_id}`) | PASS | `test_capture_lossless_messy_vietnamese_text_and_provenance`, `test_guardrail_single_repair_retry_and_fail_open_on_llm_outage` |
| AC-T004-02 (`REQ-005`, `REQ-014`) | Voice/image multimodal capture; `/inbox/{raw_id}/media` rejects unauth (`401`), traversal (`400`/`403`), returns image bytes (`200`); `purge_expired_audio` deletes audio >7d keeping `transcript_text` | Verified in pytest (`MockTransport` for Groq Whisper + Stub media + DB tampered path + query/segment traversal) and live HTTP multipart upload | PASS | `test_multimodal_media_auth_traversal_and_7day_audio_purge` + live `POST /api/v1/inbox/capture` / `GET /api/v1/inbox/{id}/media` |
| AC-T004-03 (`REQ-011`) | Mutation intent pauses via `interrupt()`, creates `pending_approvals` in preceding node (`prepare_hitl_approval`), resumes via fresh `AsyncPostgresSaver` after restart, atomic `pending -> resolving -> approved\|rejected`, duplicate tap `409`, >24h expired `410` with zero mutation | Verified both in pytest (2 separate `AsyncPostgresSaver` instances) and live HTTP across real `docker compose restart api` | PASS | `test_hitl_interrupt_restart_resume_atomic_idempotency_and_expiry` + live `PRE_RESTART_OK` -> `docker compose restart api` -> `POST_RESTART_HITL_OK` |
| AC-T004-04 (`REQ-006`, `REQ-014`) | Telegram allowlist ignores non-allowed user silently; `external_message_id` deduplicated; `callback_data` uses approval UUID only (no `thread_id`); indirect prompt injection & forwarded commands cannot delete/mutate tasks; empty bot token skips polling | Verified via `CorbenixTelegramBot` update/callback flows + `test_agent_lifespan_registers_checkpointer_and_maintenance_jobs` | PASS | `test_telegram_allowlist_dedupe_keyboard_and_prompt_injection_defense`, `test_agent_lifespan_registers_checkpointer_and_maintenance_jobs` |
| `INV-5` & Prompts | Zero cross-module `models`/`repository` imports; zero hardcoded prompt text in Python; natural Vietnamese copy without jargon (`L-003`) | `test_module_boundaries.py` & `test_no_prompt_text_hardcoded_in_python_sources` green | PASS | `tests/unit/test_module_boundaries.py`, `tests/unit/test_planning_memory_telemetry.py` |

## Changes / files
- `apps/api/app/prompts/{inbox_capture,inbox_repair,inbox_image}.yaml`
- `apps/api/app/modules/inbox/{schemas,repository,guardrail,media_service,graph,service,router}.py`
- `apps/api/app/modules/approvals/{schemas,repository,service,router}.py`
- `apps/api/app/channels/{__init__,telegram_bot}.py`
- `apps/api/app/agent_routers.py` (`+118/-6`, mounted routers, `AsyncPostgresSaver` pool lifespan, `core_routers.set_pending_approvals_provider`, `core_routers.set_rhythm_notifier`, `scheduler.register_maintenance_job` for `hourly_approval_expiry` & `daily_audio_purge`)
- `apps/api/tests/integration/test_inbox_hitl_telegram.py`
- Untouched (forbidden): `apps/api/app/{main,core_routers,scheduler}.py`, `apps/api/app/modules/*/models.py`, `apps/api/app/prompts/{first_step.yaml,loader.py}`, `alembic/**`, `apps/web/**`.

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose exec -T api pytest tests/unit tests/integration -q -p no:cacheprovider` | `corbenix-api` + `corbenix-postgres` (after final cleanup) | `0` | PASS (`71 passed, 2 warnings in 7.77s`) | Covers `test_health_and_schema.py` (8), `test_module_boundaries.py` (4), `test_planning_memory_telemetry.py` (49), `test_api_and_scheduler.py` (4), `test_inbox_hitl_telegram.py` (6) |
| Live HTTP pre-restart (`health`, `401`, `/inbox/capture` text & multipart PNG, `/inbox/{id}`, `/inbox/{id}/media`, HITL pause, `/approvals`, `/dashboard`) -> `docker compose restart api` -> post-restart `/approvals/{id}/resolve` + `409` duplicate check + DB/media cleanup | Live `corbenix-api` (`:8000`) + `corbenix-postgres` | `0` | PASS (`PRE_RESTART_OK`, `API_HEALTHY_AFTER_RESTART`, `POST_RESTART_HITL_OK`, `CLEANUP_OK`) | Observed real container restart + `GET /api/v1/health` 200 + `approved` mutation once + `409` on duplicate tap |

## Findings (real bugs caught & fixed during self-testing)
1. **BUG-01 (resolved):** `inbox/router.py` passed raw Pydantic `exc.errors()` containing a non-JSON-serializable `ValueError` instance into `HTTPException(422)`, causing `TypeError` on blank JSON capture input -> switched to `json.loads(exc.json())` and `HTTP_422_UNPROCESSABLE_CONTENT`.
2. **BUG-02 (resolved):** `guardrail._match_existing_task` previously scored substring matches with `len(folded_title) + 100`, causing a longer inert note containing the target title to outrank the shorter exact task title -> refactored with `_strip_mutation_framing` and exact/coverage/Jaccard scoring so exact/closer titles always win.
3. **BUG-03 (resolved):** `media_service.analyze_image` checked `image_bytes.startswith(b"STUB_TEXT:")`, missing payloads with PNG header bytes ahead of `STUB_TEXT:` -> scanned `image_bytes[:64]`; also Starlette decodes `%2F` before routing, so added test assertions for backslash path segment (`..%5C..`) and `?path=..` query traversal (`400`) alongside tampered DB `media_path` (`403`).

## Limitations / risk / unresolved items
- **Live external APIs NOT_RUN:** `GROQ_API_KEY`, `GEMINI_API_KEY`, and `TELEGRAM_BOT_TOKEN` are unset in local `.env`; live Groq Whisper, live Gemini multimodal/text, and live Telegram Bot API network polling are `NOT_RUN` (verified with `StubProvider`, `httpx.MockTransport`, and `CorbenixTelegramBot` update/callback tests; empty token gracefully skips polling).
- **Module SQL note (`INV-5`):** Because `planning/service.py` & `planning/models.py` were outside `T-004` allowed paths, `inbox/repository.py` writes/updates `tasks` using parameterized SQL scoped by `user_id` without importing `planning.models` or `planning.repository` (`test_module_boundaries.py` 4/4 PASS).
- **Lint/typecheck (`ruff`/`mypy`):** `NOT_RUN` (not installed in `corbenix-api` image).
- **Browser E2E:** `NOT_RUN` under `T-004` (backend scope; full API-to-PWA Journeys #1–#6 assigned to `T-007`).

## Remaining work / next owner
- Coordinator audit of `T-004` diff & evidence, commit, and Wave 3 dispatch (`T-006` evals + `T-007` Docker/restart script/live Browser E2E). DEV1 does NOT mark `T-004` DONE.
