

---
### [2026-12-06 12:22 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-013` rev 1, lease_gen 1)
- **Task card:** `ops/tasks/T-013.md`
- **Scope:** `apps/web/**`, `ops/reports/T-013-dev.md`
- **Summary:** Wave 6 Frontend (Contract v1.3): Compact `CardDetailModal` (`Xóa` / `Đóng` / `Lưu` inline with `Đánh dấu quan trọng`), minimal `AuthGate` (`Personal AI Agent`), equal-sized right bookmark tabs + Voice-to-Text (`Giọng nói`) & Enter-to-submit in `Nhập nhanh`, unified 1-card `Trợ lý AI` (`Mô hình & API`, `Hành vi & Lịch`, `Kết nối & Công cụ` with Telegram quick config + tools, `Kiểm tra nhanh`), `Giám sát` AI surfaces overview (expand on click), and decluttered 3-day `Bảng tin`.
- **Execution:** Please ACK, implement against Contract v1.3, run `typecheck`/`lint`/`vitest`/`build`, rebuild `corbenix-web`, run live browser E2E once `T-012` API is up (`GET /api/v1/telemetry/ai-surfaces` returns `200`), write `ops/reports/T-013-dev.md`, and message Coordinator when done.


---
### [2026-12-06 14:44 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-015` rev 1, lease_gen 1, branch `feat/phase2-watcher-mcp`)
- **Task card:** `ops/tasks/T-015.md`
- **Plan:** `docs/PLAN_PHASE2.md` (Contract v2.0)
- **Scope:** `apps/api/app/modules/watchdog/**`, `apps/api/app/core_routers.py`, `apps/api/tests/unit/test_watchdog_dedup.py`, `apps/api/tests/integration/test_watchdog_ws.py`, `apps/watcher/**`, `ops/reports/T-015-dev.md`
- **Summary:** Phase 2 Feature 2.1 — Watchdog event ingestion (`POST /api/v1/watchdog/events`), session dismiss (`DELETE /api/v1/watchdog/sessions/{session_key}`), anti-spam dedup/cooldown, smart stalled sweep (8m default / 20m long build/test), Realtime WebSocket (`WS /api/v1/watchdog/ws` Bearer-auth), and stdlib-only `<30 MB` RAM native Windows watcher (`apps/watcher/{hook_bridge.py,daemon.py,install_windows.ps1,README.md,tests/test_watcher.py}`).
- **Execution:** Strictly stay inside allowed scope (Dev1 is running `T-014` in parallel on `modules/mcp/**` and `agent_routers.py`). Please ACK, implement, run targeted pytest + watcher unit/RSS tests, write `ops/reports/T-015-dev.md`, and notify Coordinator.


---
### [2026-12-06 15:15 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-016` rev 1, lease_gen 1, branch `feat/phase2-watcher-mcp`)
- **Task card:** `ops/tasks/T-016.md`
- **Scope:** `apps/web/**`, `ops/reports/T-016-dev.md`
- **Summary:** Phase 2 Wave 2 Frontend: `useWatchdogWebSocket` auto-reconnecting live hook, calm non-intrusive `Trạm tác tử cục bộ` live strip on `Bảng việc` (zero clutter when idle) + `Phiên tác tử cục bộ (Trực tiếp)` section on `Giám sát`, and live `Giao thức MCP (2 chiều)` section (Server tools + External MCP servers + live `Kiểm tra` Ping) inside `Trợ lý AI → Kết nối & Công cụ`.
- **Execution:** Strictly stay inside `apps/web/**` (DEV1 is running `T-017` in parallel on backend wiring). Please ACK, implement, run `typecheck`/`lint`/`vitest`/`build`, rebuild `corbenix-web`, verify live browser E2E (including live WS push + dismiss & MCP UI), write `ops/reports/T-016-dev.md`, and notify Coordinator.
