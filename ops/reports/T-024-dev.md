# Development Report — T-024: Embed Telemetry Fix, Header-Date Inheritance, Liod 3-Tier Memory & Unified Telegram Brain

- **Task:** `T-024` (`revision: 1`, `contract: 3.2`, `lease_generation: 1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- **Branch:** `feat/phase3-digest-rag-selfhost`
- **Status:** `REVIEW_READY`

---

## Summary of Changes

1. **Embedding Error Telemetry Bugfix (`apps/api/app/core/llm_router.py`):**
   - Fixed `LLMRouter.embed()` error logging and cost estimation on `(ProviderError, EmbeddingDimensionError)` to use `getattr(self.embedder, "embedding_model", self.embedder.model)` instead of `self.embedder.model`, preventing `agent_traces` and `llm_usage_logs` from misreporting the primary chat model when embeddings fail.
   - Verified by `test_embed_error_telemetry_logs_embedding_model_not_chat_model` in `apps/api/tests/unit/test_liod_memory_and_dates.py`.

2. **Shared Header-Date Inheritance & Inbox Prompt v1.1.0 (`apps/api/app/modules/inbox/guardrail.py`, `apps/api/app/prompts/inbox_capture.yaml`):**
   - Bumped `apps/api/app/prompts/inbox_capture.yaml` to `version: "1.1.0"` with explicit rules instructing the LLM to propagate list-header dates onto child list items.
   - Added `extract_shared_header`, `_strip_leading_header_line`, `_has_explicit_time_or_period`, and updated `split_clauses`, `resolve_vietnamese_due_date`, `validate_and_normalize_extraction`, and `_rule_based_capture` in `apps/api/app/modules/inbox/guardrail.py`.
   - Capturing multi-line lists such as `"hôm nay tôi có 3 task:\n1. NCKH...\n2. POSE...\n3. Corbenix..."` strips the pure header line (zero fake header task) and assigns today's VN `due_at` (`17:00` if before `17:00` VN, else `23:59` VN) to all 3 tasks cleanly.
   - Verified by `test_shared_header_date_inheritance_po_three_task_case_and_after_17h` and `test_inbox_prompt_v11_and_memory_extractors`.

3. **Database Migration `0007_liod_memory_summaries` (`apps/api/alembic/versions/0007_liod_memory_and_summaries.py`, `apps/api/app/modules/agent_chat/models.py`):**
   - Created `user_memories` (`TimestampUserMixin`, `category` CHECK `('project', 'preference', 'habit', 'fact', 'priority_rule')`, `memory_key`, `content`, `source` CHECK `('web_chat', 'telegram', 'manual')`, `confidence`, `embedding vector(768)` with HNSW `vector_cosine_ops` index, `uq_user_memories_user_key`, `ix_user_memories_user_category`).
   - Created `agent_chat_summaries` (`TimestampUserMixin`, `thread_id`, `summary_text`, `summarized_message_count`, `uq_agent_chat_summaries_user_thread`).
   - Added `UserMemory` and `AgentChatSummary` SQLAlchemy models in `apps/api/app/modules/agent_chat/models.py` (imported by `apps/api/app/main.py` and `apps/api/alembic/env.py`).
   - Verified `alembic current` -> `0007_liod_memory_summaries (head)` and `alembic check` -> `No new upgrade operations detected.` (`exit 0`).

4. **Liod 3-Tier Memory, 10 Tools & Inline HITL Approvals (`apps/api/app/modules/agent_chat/**`, `apps/api/app/prompts/liod_{agent,memory_extract}.yaml`):**
   - **Prompts:** Bumped `apps/api/app/prompts/liod_agent.yaml` to `version: "1.1.0"` (`<long_term_user_memory>` & `<conversation_summary>` awareness, bulk capture, instant status/pin, triage guidance) and created `apps/api/app/prompts/liod_memory_extract.yaml` (`version: "1.0.0"`).
   - **3-Tier Memory Engine (`apps/api/app/modules/agent_chat/memory_engine.py`):**
     - `refresh_rolling_summary_if_needed` / `_condense_messages_deterministically`: condenses older unsummarized turns into `AgentChatSummary` once conversation history exceeds threshold.
     - `retrieve_long_term_memories` & `format_long_term_memories_for_prompt`: retrieves relevant `UserMemory` rows (semantic cosine similarity when embeddings exist + recency fallback) into prompt context within token budget.
     - `extract_rule_memories` & `extract_and_upsert_memories`: fail-safe post-turn durable memory extraction (`project`, `preference`, `habit`, `fact`, `priority_rule`) with normalized keys (`normalize_memory_key`).
   - **Expanded Toolset (`tools.py`, `guardrails.py`, `schemas.py`):**
     - `TOOL_POLICIES`: 9 `auto` tools (`get_workspace_overview`, `list_tasks`, `search_knowledge`, `get_daily_digest`, `get_agent_sessions`, `create_task`, `bulk_capture_inbox`, `update_task_status_or_priority`, `save_note`) + 1 `ask` HITL-only tool (`propose_task_mutation`).
     - Added `ChatInlineApprovalSchema` and `pending_approvals` on `ChatTurnResponse` and `ChatMessageSchema` (`repository.py`, `service.py`).
   - **Memory REST CRUD (`router.py`):**
     - `GET /api/v1/agent-chat/memories`, `POST /api/v1/agent-chat/memories` (`201`), `DELETE /api/v1/agent-chat/memories/{memory_id}`.
     - `DELETE /api/v1/agent-chat/history` also clears `AgentChatSummary` cleanly alongside messages.

5. **Unified Telegram ↔ Liod Brain & Log/Lifespan Hardening (`apps/api/app/channels/telegram_bot.py`, `apps/api/app/agent_routers.py`):**
   - Routed Telegram text and voice transcripts (Groq Whisper with DB runtime STT credentials) through `AgentChatService` (`thread_id="telegram"`, `memory_source="telegram"`), keeping Zero-Drop `inbox_raw` persistence and rendering inline Telegram approval keyboards when `approval_ids` are generated.
   - Preserved backward compatibility with `tests/integration/test_inbox_hitl_telegram.py`.
   - Added `_BotTokenLogFilter` and `_install_telegram_log_redactor()` in `apps/api/app/channels/telegram_bot.py` so `httpx` / `httpcore` / `telegram` logs scrub `https://api.telegram.org/bot<TOKEN>` to `bot[REDACTED]` in container stdout.
   - **[Coordinator-Approved Scope Addendum]** Updated `register_agent_lifespan` in `apps/api/app/agent_routers.py` to honor `app.dependency_overrides.get(get_settings)` so `TestClient` suites with overridden test settings do not boot PO's live DB Telegram bot or overwrite test Watchdog notifiers (`test_e2e_mcp_progress_to_watchdog_ws_and_telegram_dedup`).

---

## Verification Evidence & Data Safety Check

All checks below ran cleanly **after the final edits and container rebuild**:

| Check | Command | Result | Scope / Notes |
|---|---|---|---|
| Data Safety (`agent_configs`) | `docker compose exec -T postgres psql -U corbenix -d corbenix -c "SELECT user_id, primary_provider, embedding_provider, stt_provider, telegram_enabled, (telegram_bot_token_encrypted IS NOT NULL) AS has_tg_token, telegram_chat_id FROM agent_configs;"` | **PASS** (exit `0`) | PO row `00000000-0000-0000-0000-000000000001` (`gemini` / `gemini` / `groq`, `telegram_enabled=t`, `has_tg_token=t`, `telegram_chat_id=8287781615`) intact; new tests clean up isolated `uuid.uuid4()` rows |
| Container Rebuild & Health | `docker compose up -d --build api` & `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (exit `0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Alembic Migration & Drift Check | `docker compose exec -T api alembic current` & `docker compose exec -T api alembic check` | **PASS** (exit `0`) | `0007_liod_memory_summaries (head)`; `No new upgrade operations detected.` |
| Live Telegram Boot & Token Redaction | `docker compose logs api --tail 25` | **PASS** (exit `0`) | `Telegram Long Polling đã khởi động (DB/env runtime credentials).`; `httpx` URLs emit `https://api.telegram.org/bot[REDACTED]/getUpdates "HTTP/1.1 200 OK"` |
| T-024 Targeted Unit & Integration | `docker compose exec -T api pytest tests/unit/test_liod_agent.py tests/unit/test_liod_memory_and_dates.py tests/integration/test_agent_chat_and_config_tests.py -v -p no:cacheprovider` | **PASS** (exit `0`) | **`12 passed, 1 warning in 7.48s`** |
| Full Backend Suite (incl. `INV-5` & Evals) | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (exit `0`) | **`137 passed, 1 skipped, 1 warning in 41.20s`** (`0` failures; `1` skipped = `@pytest.mark.live` without `--live`; `1` existing warning from `langgraph.checkpoint.serde.jsonplus`) |
| Windows Watchdog Unit Tests | `python -m unittest apps/watcher/tests/test_watcher.py` | **PASS** (exit `0`) | **`Ran 6 tests in 0.391s OK`** |
| Frontend Suite (`apps/web/**`) | — | **NOT_RUN (by DEV1)** | Owned by `dev2` (`T-025`) |
| Live External LLM Evals (`--live`) | — | **NOT_RUN (`skipped`)** | `pytest` collected live marker as `1 skipped` |

### Observations
- During full `pytest`, the pre-existing test `test_agent_lifespan_registers_checkpointer_and_maintenance_jobs` (`test_inbox_hitl_telegram.py`, outside `T-024` scope) invokes `register_agent_lifespan(fastapi_app)` without overriding `get_settings`, causing a transient ~1s `409 Conflict` in `corbenix-api` Telegram polling logs (`06:04:24Z`) before the live container resumed clean `200 OK` polling (`06:04:35Z+`).
- Scope compliance verified via `git status --short`: all DEV1 changes stay strictly within `T-024` `allowed_scope` plus Coordinator-approved `apps/api/app/agent_routers.py`.
