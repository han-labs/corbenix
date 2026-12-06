# Development Report — T-022: Real Liod LangGraph AI Agent, Embedding/STT Tests & Telegram DB Hot-Reload

- **Task:** `T-022` (`revision: 1`, `contract: 3.1`, `lease_generation: 1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`, Gemini 4 Hydrogen XHigh)
- **Branch:** `feat/phase3-digest-rag-selfhost` (working tree cleanly scoped to `T-022` + Coordinator-approved `alembic/env.py` & `test_wave6_integrations.py` addenda)
- **Status:** `REVIEW_READY`

---

## Summary of Changes

1. **Database Schema (`apps/api/alembic/versions/0006_agent_chat_sessions.py`, `apps/api/alembic/env.py`, `apps/api/app/main.py`):**
   - Created `agent_chat_messages` table (`TimestampUserMixin`, `thread_id`, `role` check `'user'|'assistant'`, `content`, `tool_calls` JSONB, `approval_ids` JSONB, `provider`, `model`, `latency_ms`, composite index `ix_agent_chat_messages_user_thread_created`).
   - Registered `app.modules.agent_chat.models` in both `apps/api/app/main.py` and `apps/api/alembic/env.py` (Coordinator scope addendum approved).
   - Ran `alembic upgrade head` -> `0006_agent_chat_sessions (head)` and confirmed `alembic check` exits `0`.

2. **Real Liod Multi-Turn LangGraph AI Agent (`apps/api/app/modules/agent_chat/**`, `apps/api/app/prompts/liod_agent.yaml`):**
   - **`INV-5` compliant architecture:** Zero imports of any sibling module's `models` or `repository` (enforced by `test_module_boundaries.py`). All domain operations go exclusively through `PlanningService`, `MemoryService`, `DigestService`, `ApprovalService`, `WatchdogService`, `AgentConfigService`, `TelemetryService`, and `planning.router.{create_task, list_tasks}`.
   - **YAML System Prompt (`apps/api/app/prompts/liod_agent.yaml`, `version: "1.0.0"`):** Passes `test_no_prompt_text_hardcoded_in_python_sources`.
   - **Layered Guardrails (`guardrails.py`):**
     - EN/VI prompt-injection & secret-exfiltration detector (`detect_prompt_injection`) short-circuiting to refusal before any tool call.
     - Static tool policy split (`TOOL_POLICIES`): 7 `auto` tools + `propose_task_mutation` strictly `ask` (HITL-only), validated via Pydantic v2 `extra="forbid"` schemas, capped at `MAX_TOOL_ITERATIONS = 4`.
     - Output scrubber (`redact_sensitive_output`) redacting `Bearer`, `AIza...`, `gsk_...`, `sk-...`, Telegram bot tokens, and secret key-value leaks.
   - **8 Workspace Tools (`tools.py`):** `get_workspace_overview`, `list_tasks`, `search_knowledge`, `get_daily_digest`, `get_agent_sessions`, `create_task`, `save_note`, and `propose_task_mutation` (`thread_id="liod-<uuid>"`, wired into `agent_routers._resume_approval_graph` alongside `"mcp-"` so Web UI / Telegram HITL approvals mutate tasks only upon explicit approval).
   - **Stateful ReAct Graph (`graph.py`):** `input_guardrail -> assemble_memory (token_budget) -> plan_or_respond <-> execute_tool -> output_guardrail`, using runtime `AgentConfig` failover and `TelemetryRecorder` (`graph_name="liod_agent"`), plus deterministic `StubProvider` ReAct rules for offline testing.
   - **Message Tie-Break Ordering Fix (`repository.py`, `service.py`):** Explicit staggered UTC timestamps (`assistant >= user + 1ms`) plus deterministic `ORDER BY created_at ASC, role ASC` so user and assistant messages created in one turn always preserve chronological order.
   - **REST Endpoints (`router.py`, mounted in `agent_routers.py`):** Authenticated `GET/DELETE /api/v1/agent-chat/history` and `POST /api/v1/agent-chat/messages`.

3. **Embedding & STT Connection Tests (`apps/api/app/modules/agent_config/{schemas,service,router}.py`):**
   - Extended `TestConnectionRequest.slot` with `"embedding"`.
   - Implemented `_resolve_gemini_key_from_row` resolving explicit key -> primary Gemini key -> backup Gemini key -> `.env` `GEMINI_API_KEY`.
   - Verified `GeminiProvider(..., embedding_model=model).embed(["corbenix embedding check"])` asserts `len == 768` and returns clean message `"Kết nối Embedding gemini (<model>) thành công (768 chiều)."` without duplicate `trong X ms` text; updated `slot="stt"` similarly without duplicate ms suffix.

4. **Telegram DB Auto-Start & Hot-Reload (`apps/api/app/channels/telegram_bot.py`, `apps/api/app/agent_routers.py`):**
   - Added `AgentConfigService.get_telegram_runtime_credentials()` reading persisted `agent_configs` with `.env` fallback and triggering registered async reload hook right after `update_config` commits Telegram changes.
   - Added `CorbenixTelegramBot.reload()` + `asyncio.Lock` lifecycle safety + non-fatal bot init error handling + allowlist matching `.env` `TELEGRAM_ALLOWED_USER_ID` / `TELEGRAM_ALLOWED_CHAT_ID` OR persisted DB `telegram_chat_id` (`getattr`-safe for mocked updates), wired `_resolve_alert_chat_id()` across `send_rhythm_message` and `send_approval_prompt`, and updated `/start` greeting to introduce Liod.
   - Wired hot-reload in `agent_routers.py` without clobbering pre-existing custom notifiers when bot starts disabled (`started_bot == False`).

5. **Telemetry & Rhythm Polish (`apps/api/app/modules/telemetry/router.py`, `apps/api/app/modules/planning/rhythm_service.py`, `apps/api/tests/integration/test_wave6_integrations.py`):**
   - Added `liod_chat` (`"Trò chuyện với Liod"`, `area_label="Bảng việc"`, maps `liod_agent` traces) on `GET /api/v1/telemetry/ai-surfaces` and updated `test_wave6_integrations.py` (Coordinator scope addendum approved).
   - Added `"Chào buổi sáng tại Corbenix. Liod đã điểm qua lịch trình hôm nay..."` under the existing `ĐIỂM TIN SÁNG` Morning Briefing header in `rhythm_service.py`.

---

## Verification Evidence & Data Safety Check

All checks below ran cleanly **after the final edits and container rebuild**:

| Check | Command | Result | Scope / Notes |
|---|---|---|---|
| Data Safety Verification (`agent_configs`) | `docker compose exec -T postgres psql -U corbenix -d corbenix -c "SELECT user_id, primary_provider, embedding_provider, stt_provider, telegram_enabled, (telegram_bot_token_encrypted IS NOT NULL) AS has_tg_token, telegram_chat_id FROM agent_configs;"` | **PASS** (1 row intact) | PO row `00000000-0000-0000-0000-000000000001` (`gemini` / `gemini` / `groq`) untouched; all new tests isolated via disposable `uuid.uuid4()` |
| Container Rebuild & Startup Health | `docker compose up -d --build api` & `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (exit `0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Alembic Migration & Schema Drift | `docker compose exec -T api alembic current` & `docker compose exec -T api alembic check` | **PASS** (exit `0`) | `0006_agent_chat_sessions (head)`; `No new upgrade operations detected.` |
| Full Backend Suite | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (exit `0`) | **`133 passed, 1 skipped`** (`1` skipped = `@pytest.mark.live test_live_golden_dataset_evals` without `--live`; `0` failures; covers `test_liod_agent.py`, `test_agent_chat_and_config_tests.py`, `test_module_boundaries.py`, `test_planning_memory_telemetry.py`, `test_wave6_integrations.py`, `test_inbox_hitl_telegram.py`, `test_phase2_e2e.py`, and all evals) |
| Windows Watchdog Unit Tests | `python -m unittest apps/watcher/tests/test_watcher.py` | **PASS** (exit `0`) | `Ran 6 tests in 0.438s OK` |
| Frontend Suite (`apps/web/**`) | Not executed by `dev1` | **NOT_RUN (by DEV1)** | Owned strictly by `dev2` (`T-023`) |
| Live External Telegram Bot Polling & Live LLM Keys (`--live`) | Unit/integration mocked `Application` + mocked HTTP transport tested | **NOT_RUN (live external)** | Live Telegram network polling skipped on boot (`telegram_enabled=f` in DB); ready for live PO test immediately upon saving Telegram token & toggle in UI |
