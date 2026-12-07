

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


---
### [2026-12-06 16:20 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-019` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-019.md`
- **Plan:** `docs/PLAN_PHASE3.md` (Contract v3.0)
- **Scope:** `apps/api/pyproject.toml`, `apps/api/app/core/{logging_config,token_budget}.py`, `apps/api/app/main.py`, `apps/api/app/modules/memory/**`, `apps/api/tests/unit/test_document_rag.py`, `apps/api/tests/evals/test_retrieval_eval.py`, `ops/reports/T-019-dev.md`
- **Summary:** Phase 3 Option 1 AI Engineering Upgrade: pure-Python `pypdf` + MD/TXT document parser & overlapping chunker (`POST /api/v1/context-items/upload-document`), cited RAG Q&A (`POST /api/v1/context-items/ask`), `core/token_budget.py` context-window trimmer, `core/logging_config.py` structured JSON logging, and `tests/evals/test_retrieval_eval.py` measuring `Recall@5` & `MRR` across FTS-only vs Vector-only vs Hybrid RRF.
- **Execution:** Strictly stay inside allowed scope (DEV1 is running `T-018` in parallel on `alembic/0005*`, `modules/digest/**`, `prompts/digest_*.yaml`, and `agent_routers.py`). Please ACK, implement, rebuild `corbenix-api` (to install `pypdf`), run tests & retrieval evals, write `ops/reports/T-019-dev.md`, and notify Coordinator.


---
### [2026-12-06 16:36 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-020` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-020.md`
- **Scope:** `apps/web/**`, `ops/reports/T-020-dev.md`
- **Summary:** Phase 3 Wave 2 Frontend: Live DB-backed AI Digest Sources (`GET/POST/PATCH/DELETE /api/v1/digest/sources`), on-demand `Cập nhật tin AI` (`POST /api/v1/digest/refresh`), `Đã kiểm chứng nguồn` badge in `DigestReaderModal`, plus PDF/MD/TXT document upload (`POST /api/v1/context-items/upload-document`) and grounded `Hỏi tài liệu (RAG)` (`POST /api/v1/context-items/ask` with citations & token budget) inside `CardDetailModal`.
- **Execution:** Strictly stay inside `apps/web/**` (DEV1 is running `T-021` in parallel on ADRs/CI/packaging). Please ACK, implement, run `typecheck`/`lint`/`vitest`/`build`, rebuild `corbenix-web`, run live Playwright Chromium E2E, restore clean seeded demo state, write `ops/reports/T-020-dev.md`, and notify Coordinator.


---
### [2026-12-07 01:40 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-023` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-023.md` (Contract v3.1)
- **Scope:** `apps/web/**`, `ops/reports/T-023-dev.md`
- **Summary:** Unified floating circular **Liod** popup (`Chat Liod` + `Nhập nhanh` + `Chờ duyệt`) replacing the 2 rectangular bookmark tabs on `BoardView`, `Personal Command Hub` subtitle under `Corbenix`, updated modern presets (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`, `openrouter/free`, `gemini-embedding-001`), **`Kiểm tra STT`** & **`Kiểm tra Embedding`** buttons, and duplicate latency text fix.
- **CRITICAL DATA SAFETY:** PO has ALREADY saved real API keys & Telegram config in local Postgres `agent_configs`! Do NOT overwrite PO's saved `AgentConfig` or run destructive resets on `agent_configs` during E2E (use isolated `thread_id` for chat E2E and delete only your own E2E smoke items!).


---
### [2026-12-07 12:24 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-025` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-025.md` (Contract v3.2)
- **Summary:** Smooth `LiodHubPopup` UX (optimistic user bubble + animated Liod thinking pulse, progressive justified Markdown reveal, smart scroll preservation + unobtrusive floating `↓` button, Small ↔ Medium resize toggle, inline `Duyệt`/`Từ chối` buttons inside chat bubbles, keep 3 tabs), `Trí nhớ dài hạn của Liod` manager in `AgentConfigView → Hành vi & Lịch`, and clickable `gemini-embedding-001` preset chip.
- **CRITICAL DATA SAFETY:** NEVER overwrite PO's live `agent_configs` row in PostgreSQL!


---
### [2026-12-07 14:06 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-026` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-026.md`
- **Scope:** `apps/web/**`, `ops/reports/T-026-dev.md`
- **Summary:** Expressive live voice mic animation (pulsing halo ring + 3-bar equalizer wave + smooth `interimTranscript` preview) in `LiodHubPopup` (`Chat Liod` + `Nhập nhanh`), plus icon-only `RefreshCw` manual board refresh button & non-intrusive `20s`/focus background auto-sync (`placeholderData: prev => prev`) on `BoardView`.
- **CRITICAL DATA SAFETY:** NEVER modify PO's `agent_configs` or wipe live tasks/chat/memories!


---
### [2026-12-07 14:28 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-028` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-028.md` (Contract v3.3)
- **Summary:** Quick 1-click Archive tick button on `Đã xong` column cards (`status: "archived"`), compact icon-only `Thùng rác` button & `TrashModal` (7-day retention, `Khôi phục` / `Xóa hẳn`), and `Củng cố & dọn trí nhớ` action inside `Trợ lý AI → Hành vi & Lịch → Trí nhớ dài hạn của Liod`.
- **CRITICAL DATA SAFETY:** NEVER modify PO's live `agent_configs` or delete PO's real tasks/memories!
