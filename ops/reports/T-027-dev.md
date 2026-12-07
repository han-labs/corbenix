# Development Report — T-027: Done Archive vs 7-Day Trash, LRU Embedding Cache, Prefix Alignment, Semantic Compaction, Nightly Consolidation & Telegram Bridge Tools

- **Task:** `T-027` (`revision: 1`, `contract: 3.3`, `lease_generation: 1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- **Branch:** `feat/phase3-digest-rag-selfhost`
- **Status:** `REVIEW_READY`

---

## Summary of Changes

1. **Database Migration `0008_task_soft_delete` (`apps/api/alembic/versions/0008_task_soft_delete.py`, `apps/api/app/modules/planning/models.py`):**
   - Added nullable `deleted_at TIMESTAMPTZ NULL` column and `ix_tasks_user_deleted_at` index on `(user_id, deleted_at)` (`down_revision = "0007_liod_memory_summaries"`).
   - Synced `Task.deleted_at` in `apps/api/app/modules/planning/models.py`.
   - Verified `alembic current` -> `0008_task_soft_delete (head)` and `alembic check` -> `No new upgrade operations detected.` (`exit 0`).

2. **Done → Archived vs Soft-Delete 7-Day Trash (`apps/api/app/modules/planning/{repository,schemas,service,router}.py`, Coordinator-approved `planning/sql_engine.py` & `inbox/repository.py`):**
   - Excluded `deleted_at IS NOT NULL` across active planning queries (`list_tasks`, `get_task`, `update_task`, `_load_tasks_map`, `repository.get_task`, `sql_engine.{RANKED_OPEN_TASKS, OVERLOAD_DAYS, STALE_TASKS, COMPLETED_BETWEEN}`) and `inbox/repository.py` (`_LIST_OPEN_TASKS_SQL` & `apply_task_mutation`, plus HITL `delete_task` soft-deleting cleanly to 7d Trash).
   - Updated `DELETE /api/v1/tasks/{task_id}` (`?permanent=false` default soft-deletes via `deleted_at = now` returning `204`; `?permanent=true` hard-deletes even when already trashed).
   - Added `GET /api/v1/tasks/trash` (registered before `/tasks/{task_id}`, returning `TrashListResponseSchema` with `retention_days=7` and `TrashedTaskSchema` including `purge_at = deleted_at + 7d`) and `POST /api/v1/tasks/{task_id}/restore` (restoring trashed items cleanly, `404` if not in trash).
   - Added `archive_old_done_tasks(older_than_days=7)`, `purge_expired_trash(retention_days=7)`, and `list_recently_completed(days=7)` on `PlanningService`.

3. **Pure-Stdlib LRU TTL Embedding Cache & Prompt Prefix Alignment (`apps/api/app/core/cache.py`, `apps/api/app/core/llm_router.py`, `apps/api/app/prompts/liod_agent.yaml` v1.2.0):**
   - Created `TtlLruCache` in `apps/api/app/core/cache.py` (`OrderedDict`, `RLock`, monotonic TTL `1800s`, `max_size=512`, hit/miss `stats()`, shared `EMBEDDING_CACHE`, `clear_embedding_cache`, `get_embedding_cache_stats`).
   - Integrated per-item caching into `LLMRouter.embed()` keyed by `(provider_name, actual_embedding_model, normalized_nfc_whitespace_text)`: preserves batch order, skips HTTP & redundant telemetry on hits, embeds only misses in batch, never caches errors/invalid dimensions, and preserves T-024 `emb_model` error telemetry.
   - Bumped `apps/api/app/prompts/liod_agent.yaml` to `version: "1.2.0"`, placing static persona, guardrails, `<tools>` catalog (12 tools), and JSON output contract in `system` (with `LLMRouter` appending `<user_preferences>` cleanly) while shifting per-turn `current_time_vn`, `<long_term_user_memory>`, `<memory_context>`, `<conversation_summary>`, `<conversation_history>`, `<user_message>`, and `<tool_observations>` to `user` so `system` stays byte-identical across turns.

4. **Semantic Compaction, Nightly Memory Consolidation & Scheduler (`apps/api/app/prompts/liod_summary_compact.yaml`, `apps/api/app/modules/agent_chat/{memory_engine,schemas,service,router,graph}.py`, `apps/api/app/agent_routers.py`):**
   - Created `apps/api/app/prompts/liod_summary_compact.yaml` (`version: "1.0.0"`).
   - Upgraded `refresh_rolling_summary_if_needed()` to run `router.complete_structured("liod_summary_compact", ...)` -> `CompactedSummaryOutput` when non-stub LLM is active, falling back safely to `_condense_messages_deterministically()` when offline or on provider error.
   - Added `consolidate_memory_and_lifecycle()` (`POST /api/v1/agent-chat/memories/consolidate` -> `ConsolidationResponse`): archives `done` tasks `>7d` (retaining DB history), purges Trash `>7d`, upserts `habit:weekly_rhythm` strictly from non-deleted completed tasks in the last 7 days, and deduplicates near-identical `user_memories` (normalized text match or `cosine >= 0.92`, keeping higher confidence/newer record).
   - Registered `nightly_memory_and_lifecycle` job at `02:00` (`Asia/Ho_Chi_Minh`) in `apps/api/app/agent_routers.py` and clean unregistration on shutdown.

5. **On-Demand Telegram Bridge Tools (`apps/api/app/modules/agent_chat/{tools,guardrails,schemas,graph,__init__}.py`, `apps/api/app/agent_routers.py`):**
   - Kept Web (`thread_id="default"`) and Telegram (`thread_id="telegram"`) histories strictly separate by default.
   - Added `read_recent_telegram_messages(limit=5)` (`auto`) and `send_telegram_note(message)` (`auto`, backed by `set_telegram_note_sender` wired inside `_bind_telegram_notifiers` in `agent_routers.py`) -> **12 tools total (11 `auto` + 1 `ask`)**.
   - Updated `apps/api/tests/unit/test_liod_agent.py` (Coordinator scope addendum approved) for `liod_agent` v1.2.0 and 11-auto / 1-ask policy split.

---

## Verification Evidence & Data Safety Check

All checks below ran cleanly **after the final edits and `corbenix-api` container rebuild**:

| Check | Command | Result | Scope / Notes |
|---|---|---|---|
| Data Safety (`agent_configs` & live `tasks`) | `docker compose exec -T postgres psql -U corbenix -d corbenix -c "SELECT user_id, primary_provider, embedding_provider, stt_provider, telegram_enabled, (telegram_bot_token_encrypted IS NOT NULL) AS has_tg_token, telegram_chat_id FROM agent_configs;"` & live `tasks` count | **PASS** (exit `0`) | PO row `00000000-0000-0000-0000-000000000001` (`gemini` / `gemini` / `groq`, `telegram_enabled=t`, `has_tg_token=t`, `telegram_chat_id=8287781615`) intact; PO `tasks`: `total_tasks=10`, `active_tasks=10`, `trashed_tasks=0` |
| Container Rebuild & Health | `docker compose up -d --build api` & `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (exit `0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Alembic Migration & Drift | `docker compose exec -T api alembic current` & `docker compose exec -T api alembic check` | **PASS** (exit `0`) | `0008_task_soft_delete (head)`; `No new upgrade operations detected.` |
| Live Telegram Polling Logs | `docker compose logs api --tail 20` | **PASS** (exit `0`) | Continuous `POST https://api.telegram.org/bot[REDACTED]/getUpdates "HTTP/1.1 200 OK"`, zero token leaks |
| T-027 Targeted Suite + Liod Agent | `docker compose exec -T api pytest tests/unit/test_lifecycle_cache_compaction.py tests/unit/test_liod_agent.py -v -p no:cacheprovider` | **PASS** (exit `0`) | **`12 passed, 1 warning in 2.60s`** (`0` failures) |
| Full Backend Suite (`INV-5` + Evals) | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (exit `0`) | **`145 passed, 1 skipped, 1 warning in 41.02s`** (`0` failures; `1` skipped = `@pytest.mark.live` without `--live`; existing `JsonPlusSerializer` warning) |
| Windows Watchdog Unit Tests | `python -m unittest apps/watcher/tests/test_watcher.py` | **PASS** (exit `0`) | **`Ran 6 tests in 0.479s OK`** |
| Frontend Suite (`apps/web/**`) | — | **NOT_RUN (by DEV1)** | Owned strictly by `dev2` (`T-028`) |
| Live External LLM Evals (`--live`) | — | **NOT_RUN (`skipped`)** | `pytest` collected `@pytest.mark.live` test as `1 skipped` |
