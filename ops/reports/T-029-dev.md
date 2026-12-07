# Development Report — T-029: Watchdog Station Config, Pass/Fail Telemetry & Mobile-Friendly Emoji Telegram Alerts

- **Task:** `T-029` (`rev-1`, `lease-029-1`, Contract v3.4)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- **Branch:** `feat/phase3-digest-rag-selfhost`
- **Status:** `REVIEW_READY`

---

## Summary of Changes

1. **Alembic `0009_watchdog_prefs` & `WatchdogConfig` Persistence (`apps/api/alembic/versions/0009_watchdog_prefs.py`, `apps/api/app/modules/watchdog/models.py`):**
   - Added `watchdog_configs` table (`revision = "0009_watchdog_prefs"`, `down_revision = "0008_task_soft_delete"`) with `user_id` PK, `telegram_alerts_enabled`, `watch_codex`, `watch_antigravity`, `notify_done`, `notify_waiting_approval`, `notify_error`, `notify_stalled`, `stall_minutes` (`8`), `long_command_stall_minutes` (`20`), `cooldown_seconds` (`300`), and `updated_at`.
   - Added `WatchdogConfig` ORM model in `apps/api/app/modules/watchdog/models.py` (already imported by both `apps/api/app/main.py` and `apps/api/alembic/env.py`).
   - Verified `alembic current` -> `0009_watchdog_prefs (head)` and `alembic check` -> `No new upgrade operations detected.` (`exit 0`).

2. **Watchdog Preferences REST, Test Alert & Service Enforcement (`apps/api/app/modules/watchdog/{schemas,service,router}.py`, `apps/api/app/core_routers.py`):**
   - Added `WatchdogConfigSchema`, `WatchdogConfigUpdate` (bounds validated: `stall_minutes` `2..60`, `long_command_stall_minutes` `5..120`, `cooldown_seconds` `30..3600`), `WatchdogTestAlertRequest` (`tool_name: Literal["codex", "antigravity"] = "codex"`), and `WatchdogTestAlertResponse` (`{ ok, delivered, message, preview_text }`).
   - Registered authenticated `GET /api/v1/watchdog/config` (non-mutating defaults when row absent), `PUT /api/v1/watchdog/config` (upsert), and `POST /api/v1/watchdog/test-alert` (attempts delivery safely without 500 if Telegram disabled/unpaired).
   - Added `is_alert_allowed_by_config(cfg, tool_name, status)` and per-user DB config loading inside `WatchdogService.record_event` and `WatchdogService.sweep_stalled_sessions` (suppressing Telegram notifications cleanly when disabled without poisoning `last_notified_status`, and applying DB `stall_minutes`, `long_command_stall_minutes`, and `cooldown_seconds` by default while honoring explicit override arguments).
   - Updated `core_routers._run_watchdog_stalled_sweep()` to call `sweep_stalled_sessions(all_users=True)` so live DB `WatchdogConfig` thresholds apply directly on the 60s sweep.

3. **Mobile-Friendly Emoji Telegram Alerts (`apps/api/app/modules/planning/rhythm_service.py`, `apps/api/app/channels/telegram_bot.py`, `apps/api/app/modules/watchdog/service.py`):**
   - **`📋` Workboard:** Prefixed Morning Briefing (`📋 Bảng việc · Điểm tin sáng (DD/MM)`) & Evening Wrap-up (`📋 Bảng việc · Tổng kết tối (DD/MM)`) in `rhythm_service.py`, and updated `CorbenixTelegramBot.send_approval_prompt` to emit `📋 Bảng việc · Cần duyệt (<Loại>)` above inline `Phê duyệt` / `Từ chối` buttons.
   - **`🛡️` Liod AI Agent:** Added `format_liod_telegram_reply(text, is_relay=...)` in `telegram_bot.py` (`🛡️ Liod` for Telegram `/start`, chat/voice/fallback replies, and `🛡️ Liod · Ghi chú` for `send_rhythm_message("relay", ...)`, never duplicating `🛡️`).
   - **`🤖` Agent Station (`WatchdogService.format_alert_text` & `send_watchdog_alert`):** Standardized compact phone format (`🤖 Trạm tác tử · <Hoàn tất|Chờ duyệt quyền|Gặp lỗi|Nghi tạm dừng>` + `Công cụ: <Codex|Antigravity> · <project>` + optional summary), and updated `send_watchdog_alert` to return `bool` for accurate delivery status in `test-alert`.

4. **Additive Telemetry Pass/Fail Metrics (`apps/api/app/modules/telemetry/{schemas,router}.py`):**
   - Added additive `success_count: int = 0` and `success_rate_pct: float = 0.0` (`round((success_count / total) * 100.0, 1)` when `total > 0`, else `0.0`) via `_calc_success_metrics` to both `TelemetrySummarySchema` (`GET /api/v1/telemetry/summary`) and `AiSurfaceItemSchema` (`GET /api/v1/telemetry/ai-surfaces`).
   - Preserved the exact 7 surface IDs unchanged: `quick_capture`, `voice_stt`, `semantic_search`, `digest_curator`, `daily_rhythm`, `sandbox_agent`, `liod_chat`.

5. **Tests (`apps/api/tests/`):**
   - Created `apps/api/tests/unit/test_watchdog_config_and_alerts.py` (5 comprehensive tests covering `watchdog/config` CRUD/validation, service enforcement, `test-alert` delivery/offline preview, `📋`/`🛡️`/`🤖` emoji formats, and Telemetry `summary`/`ai-surfaces` pass rates).
   - Updated legacy literal assertions in `test_watchdog_dedup.py`, `test_phase2_e2e.py`, `test_watchdog_ws.py`, `test_api_and_scheduler.py`, and `test_agent_chat_and_config_tests.py` to match the new emoji/casing formats cleanly.

---

## Verification Evidence & Data Safety Check

All checks below ran cleanly **after the final edits and `corbenix-api` container rebuild**:

| Check | Command | Result | Scope / Notes |
|---|---|---|---|
| Data Safety (`agent_configs` & live `tasks`) | `docker compose exec -T postgres psql -U corbenix -d corbenix -c "SELECT user_id, primary_provider, embedding_provider, stt_provider, telegram_enabled, (telegram_bot_token_encrypted IS NOT NULL) AS has_tg_token, telegram_chat_id FROM agent_configs;"` & live `tasks` count | **PASS** (exit `0`) | PO row `00000000-0000-0000-0000-000000000001` (`gemini` / `gemini` / `groq`, `telegram_enabled=t`, `has_tg_token=t`, `telegram_chat_id=8287781615`) intact; PO `tasks`: `total_tasks=10`, `active_tasks=10`, `trashed_tasks=0` |
| Container Rebuild & Health | `docker compose up -d --build api` & `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (exit `0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Alembic Migration & Drift | `docker compose exec -T api alembic current` & `docker compose exec -T api alembic check` | **PASS** (exit `0`) | `0009_watchdog_prefs (head)`; `No new upgrade operations detected.` |
| Live Telegram Polling Logs | `docker compose logs api --tail 15` | **PASS** (exit `0`) | Clean `POST https://api.telegram.org/bot[REDACTED]/getUpdates "HTTP/1.1 200 OK"`, zero token leaks |
| T-029 Targeted Tests | `docker compose exec -T api pytest tests/unit/test_watchdog_config_and_alerts.py -v -p no:cacheprovider` | **PASS** (exit `0`) | **`5 passed, 1 warning in 0.99s`** |
| Full Backend Suite (`INV-5` + Evals) | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (exit `0`) | **`150 passed, 1 skipped, 1 warning in 38.33s`** (`0` failures; `1` skipped = `@pytest.mark.live` without `--live`) |
| Windows Watchdog Unit Tests | `python -m unittest apps/watcher/tests/test_watcher.py` | **PASS** (exit `0`) | **`Ran 6 tests in 0.443s OK`** |
| Frontend Suite (`apps/web/**`) | — | **NOT_RUN (by DEV1)** | Strictly outside DEV1 scope (owned by `dev2` `T-030`) |
| Live External LLM Evals (`--live`) | — | **NOT_RUN (`skipped`)** | `pytest` collected `@pytest.mark.live` test as `1 skipped` |
