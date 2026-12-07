# Development Report — T-033: Brand & Natural Copy Alignment + Comfortable Free-Tier Liod Chat

- **Task:** `T-033` (`rev-1`, `lease-033-1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- **Branch:** `feat/phase3-digest-rag-selfhost`
- **Status:** `REVIEW_READY`

---

## Summary of Changes

1. **Brand & Natural Vietnamese/English Copy Alignment:**
   - `apps/api/app/main.py`: Updated FastAPI app `description` to `"Corbenix - Personal Work Sanctuary"`.
   - `apps/api/pyproject.toml`: Updated package `description` to `"Corbenix - Personal Work Sanctuary API"`.
   - `apps/api/app/modules/agent_config/service.py`: Updated `daily_rhythm` integration `name` to `"Điểm tin sáng / tối"`.
   - `apps/api/app/modules/telemetry/router.py`: Updated `daily_rhythm` surface `name` to `"Điểm tin ngày & Telegram"`, refreshed `dr_notes` wording (`"Điểm tin sáng / tối..."`, `"lịch ..."`, `"Điểm tin chạy trên Web..."`), and updated `sandbox_agent` `area_label` to `"AI Agent"`.
   - `apps/api/app/modules/planning/rhythm_service.py`: Updated stable workload copy to `"Lịch hạn ổn định — không có dồn hạn hay việc bỏ quên."`.

2. **Comfortable Free-Tier Liod Chat & Expanded Working Context:**
   - `apps/api/app/modules/agent_chat/graph.py`: Expanded `_HISTORY_TOKEN_BUDGET` (`800 -> 2400`) and `_MEMORY_TOKEN_BUDGET` (`900 -> 1200`).
   - `apps/api/app/modules/agent_chat/memory_engine.py`:
     - Expanded `WORKING_WINDOW_SIZE` (`10 -> 14`) and `ROLLING_SUMMARY_TRIGGER_TOTAL` (`12 -> 16`).
     - Added `should_extract_long_term_memory(user_message: str) -> bool` to gate secondary LLM memory extraction calls (~50% Free Tier RPM savings on casual greetings, short acknowledgments, and general Q&A) while preserving durable user cues (explicit `"nhớ"` / `"ghi nhớ"` / `"remember"`, rule extractors, project/habit/preference keywords) and blocking prompt injections.
     - Added compound-word sanitization in `cue_probe` (`re.sub(r"\b(?:giải|chú)\s+thích\b", "", cleaned, flags=re.IGNORECASE)`) so Vietnamese Q&A phrases containing `"Giải thích..."` or `"Chú thích..."` do not false-trigger preference cue `"thích"`.
   - `apps/api/app/modules/agent_chat/service.py`: Gated `extract_and_upsert_memories(...)` with `not turn.get("blocked") and should_extract_long_term_memory(payload.message)`.
   - `apps/api/app/prompts/liod_agent.yaml`: Bumped prompt to `version: "1.3.0"`, retaining all guardrails, 12 tools, and HITL requirements while encouraging natural open conversation (`TRÒ CHUYỆN MỞ & CHỌN CÔNG CỤ LINH HOẠT`) when tools are unnecessary.

3. **Tests Added & Updated (`apps/api/tests/**`):**
   - `apps/api/tests/unit/test_liod_memory_and_dates.py`: Added `test_free_tier_rpm_gate_budgets_and_natural_copy` (negative/positive cue cases incl. `"Giải thích giúp mình..."` + live `httpx.MockTransport` call-count assertion inside `AgentChatService.send_message`) and `test_telemetry_and_agent_config_natural_copy` (`/api/v1/agent-config` and `/api/v1/telemetry/ai-surfaces` assertions).
   - `apps/api/tests/unit/test_liod_agent.py`: Updated Liod YAML prompt version check to `"1.3.0"`.
   - `apps/api/tests/unit/test_lifecycle_cache_compaction.py` and `apps/api/tests/integration/test_agent_chat_and_config_tests.py`: Updated rolling-summary message batch counts (`20` / `20..36`, `range(1, 11)`) to align with `WORKING_WINDOW_SIZE = 14`.

---

## Verification Evidence & Data Safety Check

All checks below ran cleanly **after the final edits and `corbenix-api` container rebuild** (`task-2021`, exit `0`):

| Check | Command | Result | Scope / Notes |
|---|---|---|---|
| Stale Copy Zero Scan | `Select-String -Path (Get-ChildItem apps/api -Recurse -File -Include *.py,*.yaml,*.toml).FullName -Pattern 'Honest Chief of Staff\|Nhịp ngày\|Nhắc nhịp\|Nhịp hạn\|Trợ lý AI' -CaseSensitive:$false` | **PASS** (`ZERO_STALE_COPY_MATCHES`) | `0` matches across `apps/api` `*.py`, `*.yaml`, `*.toml` |
| Container Rebuild & Health | `docker compose up -d --no-deps --build api` & `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (exit `0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Alembic Migration & Drift | `docker compose exec -T api alembic current` & `docker compose exec -T api alembic check` | **PASS** (exit `0`) | `0009_watchdog_prefs (head)`; `No new upgrade operations detected.` |
| Targeted T-033 Unit Tests | `docker compose exec -T api pytest tests/unit/test_liod_memory_and_dates.py tests/unit/test_liod_agent.py -v -p no:cacheprovider` | **PASS** (exit `0`) | **`9 passed, 1 warning in 1.25s`** (RPM gate, copy, budgets, prompt v1.3.0, guardrails) |
| Full Backend Suite | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (exit `0`) | **`152 passed, 1 skipped, 1 warning in 43.33s`** (`0` failures; `tests/evals` skip check: `6 passed, 1 skipped, 1 warning in 9.57s`, `test_live_golden_dataset_evals` skipped unless `--live` is passed) |
| Live Data Safety & Telegram | `docker compose exec -T postgres psql ...` + `docker compose logs api --tail 15` | **PASS** (exit `0`) | `agent_configs` (`cdc9de6c-2cfc-4580-bc05-126c43efd438` for user `00000000-...-0001`: `gemini`/`gemini`/`groq`, `telegram_enabled=t`, `has_tg_token=t`, `telegram_chat_id=8287781615`), `tasks` (`total=10`, `active=10`, `trashed=0`), Telegram `deleteWebhook`/`getUpdates` `200 OK` (`bot[REDACTED]`) |
| Frontend Scope (`apps/web/**`) | — | **NOT_RUN (by DEV1)** | Owned by `dev2` (`T-034`) |
