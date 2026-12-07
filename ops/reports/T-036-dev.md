# Development Report — T-036: Multi-Thread Liod Chat APIs, Optional Self-Hosted Ollama Profile & Live/Self-Hosted Benchmark Runner

- **Task:** `T-036` (`rev-1`, `lease-036-1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- **Branch:** `feat/phase4-multithread-i18n-benchmarks-readme`
- **Status:** `REVIEW_READY`

---

## Summary of Changes

1. **Part 1 — Multi-Thread Liod Chat (`0010_liod_chat_threads`, Shared LTM):**
   - `apps/api/app/modules/agent_chat/models.py`: Added `AgentChatThread(TimestampUserMixin, Base)` mapped to `agent_chat_threads` (`id`, `user_id` indexed, `thread_id` unique per `(user_id, thread_id)`, `title` max `120` chars defaulting to `"Cuộc trò chuyện mới"`, `created_at`, `updated_at`, `ix_agent_chat_threads_user_updated`).
   - `apps/api/alembic/versions/0010_liod_chat_threads.py`: Added Alembic revision `0010_liod_chat_threads` (`down_revision = "0009_watchdog_prefs"`) creating `agent_chat_threads` and matching indexes `ix_agent_chat_threads_user_id` and `ix_agent_chat_threads_user_updated`.
   - `apps/api/app/main.py` & `apps/api/alembic/env.py`: Explicitly imported `AgentChatThread` alongside domain models so `alembic check` reports zero drift.
   - `apps/api/app/modules/agent_chat/schemas.py`: Added `ChatThreadCreateRequest`, `ChatThreadSummarySchema`, and `ChatThreadDeleteResponse`.
   - `apps/api/app/modules/agent_chat/repository.py`:
     - Added `derive_thread_title`, `get_thread`, `create_thread`, `touch_or_create_thread`, `backfill_legacy_web_threads`, `list_threads_with_stats`, and `delete_thread_cascade`.
     - `backfill_legacy_web_threads` automatically discovers any pre-migration non-Telegram web thread in `agent_chat_messages` (e.g., `"default"`), backfilling title from first user message (up to 60 chars, single-line) or `"Cuộc trò chuyện chính"` for `"default"` (and `"Cuộc trò chuyện mới"` otherwise).
     - `list_threads_with_stats` strictly excludes `"telegram"`, sorts by `updated_at DESC`, and computes `message_count` + `last_message_preview` cleanly without N+1 queries.
     - `delete_thread_cascade` deletes messages, rolling summaries, and thread metadata while strictly preserving shared `user_memories`.
   - `apps/api/app/modules/agent_chat/service.py` & `router.py`:
     - `GET /api/v1/agent-chat/threads`
     - `POST /api/v1/agent-chat/threads` (`201 Created`, accepts optional `ChatThreadCreateRequest` / `{}` / empty body, creates `chat-<hex10>`)
     - `DELETE /api/v1/agent-chat/threads/{thread_id}` (rejects `"telegram"` with `HTTP 400`, preserves shared `user_memories`)
     - Auto-touch & auto-title inside `AgentChatService.send_message` for non-Telegram turns.

2. **Part 2 — Optional Self-Hosted Ollama Profile (`docker-compose.yml`):**
   - Added `ollama` service under `profiles: ["selfhost"]` (`ollama/ollama:latest`, container `corbenix-ollama`, `127.0.0.1:11434:11434`, volume `corbenix_ollama_data:/root/.ollama`, `restart: unless-stopped`) plus top-level volume `corbenix_ollama_data`.
   - Default `docker compose up -d` does not launch `corbenix-ollama`.

3. **Part 3 — Cloud API (`--live-db`) vs. Self-Hosted Ollama (`--ollama-model`) Benchmark Harness:**
   - `apps/api/tests/evals/live_compare.py`: Added 12-sample curated Vietnamese structured-JSON & guardrail evaluator (`BENCHMARK_12_SAMPLE_IDS` from `golden_dataset_vi.json`, `evaluate_structured_12_samples`, `resolve_db_cloud_config`, `probe_openai_compat_reachable`, `scrub_secrets`) using Corbenix's real `LLMRouter` (`inbox_capture` -> `CaptureExtractionResult`) and in-memory telemetry recording (zero DB writes, zero leaked API keys).
   - `scripts/run_benchmarks.py`: Extended with `--live-db`, `--ollama-model`, `--ollama-url`, `--pacing-seconds`, and Section **6. Cloud API vs. Self-Hosted Local LLM Comparison** table (plus `corbenix-ollama` container RSS probe), while preserving fast offline default execution (`python scripts/run_benchmarks.py`).
   - `docs/BENCHMARKS.md` was kept untouched by `dev1` (written by Coordinator after live/Ollama execution).

4. **Tests Added & Cleanup Hardened (`apps/api/tests/**`):**
   - `apps/api/tests/integration/test_agent_chat_and_config_tests.py`: Added `test_multi_thread_liod_chat_lifecycle_and_shared_memory_preservation` and added `AgentChatThread` cleanup.
   - `apps/api/tests/unit/test_liod_memory_and_dates.py`: Added `test_derive_thread_title_formatting_and_truncation` and `AgentChatThread` cleanup.
   - `apps/api/tests/unit/test_lifecycle_cache_compaction.py`: Added `AgentChatThread` cleanup.
   - `apps/api/tests/unit/test_live_benchmark_harness.py`: Added unit coverage for 12-sample curation, secret scrubbing, mock `OpenAICompatibleProvider` JSON-error/accuracy metrics, `--live-db` in-memory key decryption, and unreachable Ollama `NOT_RUN` probe.

---

## Verification Evidence & Data Safety Check

All checks below executed **after final edits and `corbenix-api` container rebuild** (`task-2254`, exit `0`):

| Check | Command | Result | Observed Output |
|---|---|---|---|
| Docker Compose Validation | `docker compose config -q` & `docker compose ps` | **PASS** (`exit 0`) | Valid config; only `postgres`, `api`, `web` running (`corbenix-ollama` skipped under `selfhost` profile) |
| Alembic Migration & Drift | `docker compose exec -T api alembic upgrade head && alembic current && alembic check` | **PASS** (`exit 0`) | `0010_liod_chat_threads (head)`; `No new upgrade operations detected.` |
| API Container Health | `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (`exit 0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Targeted Feature & Boundary Tests | `docker compose exec -T api pytest tests/integration/test_agent_chat_and_config_tests.py tests/unit/test_live_benchmark_harness.py tests/unit/test_liod_memory_and_dates.py tests/unit/test_module_boundaries.py -v -p no:cacheprovider` | **PASS** (`exit 0`) | **`19 passed, 1 warning in 39.94s`** |
| Full Backend Suite | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (`exit 0`) | **`157 passed, 1 skipped, 1 warning in 59.14s`** (`0` failures; `tests/evals` skip verified via `-rs`: `test_live_golden_dataset_evals` skipped unless `--live` is passed) |
| Benchmark Script Scratch Smoke Run | `python scripts/run_benchmarks.py --runner docker --ollama-model qwen2.5:7b --output ...scratch/t036_bench_smoke.md` | **PASS** (`exit 0`) | Offline evals + Watchdog (`19.62 MiB`) + Docker RSS (`226.39 MiB`) `PASS`; `--live-db`/`--ollama-model` honestly `NOT_RUN` (`corbenix-ollama` absent) |
| Live DB Safety & Telegram | Postgres queries on `agent_configs`, `tasks`, `user_memories`, `agent_chat_threads` + `docker compose logs api --tail 15` | **PASS** (`exit 0`) | `agent_configs` (`cdc9de6c-2cfc-4580-bc05-126c43efd438`: `gemini`/`gemini`/`groq`, `telegram_enabled=t`, `has_tg_token=t`, `telegram_chat_id=8287781615`), `tasks=10` (`active=10`, `trashed=0`), `user_memories=1`, `orphan_test_rows=0`; Telegram `getUpdates` `200 OK` |
| Docs / Frontend Scope (`apps/web/**`, `README.md`, `docs/BENCHMARKS.md`) | `git status --short` check | **NOT_RUN (by DEV1)** | Untouched (`docs/BENCHMARKS.md` reserved for Coordinator; `apps/web/**` reserved for `dev2`) |
