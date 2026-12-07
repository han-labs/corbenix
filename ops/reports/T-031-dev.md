# Development Report — T-031: Rename `"tác tử / tác nhân"` -> `"Agent / agent"` Across Backend

- **Task:** `T-031` (`rev-1`, `lease-031-1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- **Branch:** `feat/phase3-digest-rag-selfhost`
- **Status:** `REVIEW_READY`

---

## Summary of Changes

Replaced all occurrences of `"tác tử"` / `"Tác tử"` / `"tác nhân"` / `"Tác nhân"` across `apps/api/**` with **`Agent`** / **`agent`**:

1. **`apps/api/app/modules/watchdog/service.py`:**
   - Updated `format_alert_text(...)` header to **`🤖 Trạm Agent · {status_label}`** (`Hoàn tất`, `Chờ duyệt quyền`, `Gặp lỗi`, `Nghi tạm dừng`).
   - Updated `format_alert_text` and `send_test_alert` docstrings to reference `🤖 Trạm Agent`.
2. **`apps/api/app/modules/watchdog/router.py`:**
   - Updated `send_watchdog_test_alert` docstring to reference `🤖 Trạm Agent`.
3. **`apps/api/app/modules/agent_config/service.py`:**
   - Updated `mcp_tools` integration description to `"Kết nối công cụ cục bộ và agent nền ở giai đoạn tiếp theo."`.
4. **`apps/api/app/main.py`:**
   - Verified FastAPI `title="Corbenix API"` cleanly (no changes needed).
5. **Tests Updated (`apps/api/tests/**`):**
   - `apps/api/tests/evals/test_retrieval_eval.py`: `"Theo dõi agent cục bộ qua WebSocket Watchdog"` (keeps Hybrid Retrieval eval passing cleanly).
   - `apps/api/tests/unit/test_watchdog_config_and_alerts.py`: updated `🤖 Trạm Agent` assertions & comments.
   - `apps/api/tests/unit/test_watchdog_dedup.py`, `apps/api/tests/integration/test_phase2_e2e.py`, `apps/api/tests/integration/test_watchdog_ws.py`: updated alert prefix assertions to `"🤖 Trạm Agent"`.

---

## Verification Evidence & Data Safety Check

All checks below ran cleanly **after the final edits and `corbenix-api` container rebuild**:

| Check | Command | Result | Scope / Notes |
|---|---|---|---|
| Zero Remaining Occurrences | `Select-String -Path (Get-ChildItem apps/api -Recurse -File -Exclude *.pyc).FullName -Pattern 'tác tử\|tác nhân\|tac tu\|tac nhan' -CaseSensitive:$false` | **PASS** (`ZERO_MATCHES_IN_APPS_API`) | `0` matches across all code, YAML, and tests in `apps/api/**` |
| Container Rebuild & Health | `docker compose up -d --no-deps --build api` & `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (exit `0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Alembic Migration & Drift | `docker compose exec -T api alembic current` & `docker compose exec -T api alembic check` | **PASS** (exit `0`) | `0009_watchdog_prefs (head)`; `No new upgrade operations detected.` |
| Live Data Safety & Telegram Polling | Postgres `agent_configs` & `tasks` queries + `docker compose logs api --tail 15` | **PASS** (exit `0`) | PO `agent_configs` (`00000000-0000-0000-0000-000000000001`: `gemini`/`gemini`/`groq`, `telegram_enabled=t`, `has_tg_token=t`, `telegram_chat_id=8287781615`) & 10 active `tasks` intact; Telegram `200 OK` polling (`bot[REDACTED]`) |
| Full Backend Suite (incl. Retrieval Eval) | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (exit `0`) | **`150 passed, 1 skipped, 1 warning in 43.11s`** (`0` failures; `1` skipped = `@pytest.mark.live` without `--live`) |
| Frontend Scope (`apps/web/**`) | — | **NOT_RUN (by DEV1)** | Owned strictly by `dev2` |
