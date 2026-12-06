# Task report — T-023 — DEV2
- Plan revision / contract version: `1` / `3.1`
- Lease generation / correlation ID: `1` / `assign-t023-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / scope reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase3-digest-rag-selfhost` (working-tree changes strictly scoped under `apps/web/**`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Accurate Brand Subtitle (`AuthGate.tsx` & `Sidebar.tsx`) | Replace `"Personal AI Agent"` directly under `Corbenix` with `Personal Command Hub` in both `AuthGate.tsx` and `Sidebar.tsx`, with no lore paragraphs. | Replaced `"Personal AI Agent"` with `Personal Command Hub` cleanly in both `AuthGate.tsx` and `Sidebar.tsx`; no lore text added. Verified in Vitest and live `t023-01-authgate.png` + `t023-02-board-launcher.png`. | PASS | [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx), [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx) |
| AC-2 — Circular Floating Launcher & 3-Tab `LiodHubPopup` (`BoardView.tsx`, `LiodHubPopup.tsx`) | Remove the 2 right-edge bookmark tabs (`Nhập nhanh`, `Chờ duyệt`) & old drawer from `BoardView.tsx`; replace with one `56×56` circular bottom-right launcher (`Mở trợ lý Liod`) with pending approval count badge opening a rounded 3-tab popup (`Chat Liod` default, `Nhập nhanh`, `Chờ duyệt`). | Removed old bookmark tabs and slide-over drawer from `BoardView.tsx`; mounted circular `w-14 h-14 rounded-full` `Mở trợ lý Liod` launcher at `fixed bottom-6 right-6 z-40` with ochre approval badge and rounded 3-tab `LiodHubPopup` (`Chat Liod`, `Nhập nhanh`, `Chờ duyệt`) matching Retro-Parchment Codex theme (`Esc` closes cleanly). | PASS | [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx), [LiodHubPopup.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/LiodHubPopup.tsx), [useVoiceDictation.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/hooks/useVoiceDictation.ts) |
| AC-3 — `Chat Liod` Multi-Turn Persistence, Tool Traces, Voice & Board Auto-Refresh | Load persisted `GET /api/v1/agent-chat/history?thread_id=default`, show 3 starter chips when empty, support multi-turn reload persistence, voice mic (`vi-VN`), `Enter` submit, expandable `Đã dùng N công cụ` traces, `Xem mục Chờ duyệt` shortcut, `Cuộc trò chuyện mới` clear, and automatic invalidation on `board_mutated` / `approval_created`. | Implemented Contract v3.1 types, client methods, and React Query hooks (`useAgentChatHistoryQuery`, `useSendAgentChatMutation`, `useClearAgentChatMutation`) invalidating telemetry + `dashboard`/`tasks`/`context-items` on `board_mutated || approval_created`. Verified starter chips, multi-turn `get_workspace_overview` tool trace expansion, reload persistence, `Nhập nhanh` & `Chờ duyệt` tabs, voice dictation, and clear chat in Vitest and live E2E. | PASS | [corbenix.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/types/corbenix.ts), [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts), [LiodAgentAndConfig.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/LiodAgentAndConfig.test.tsx) |
| AC-4 — `AgentConfigView` Presets, `Kiểm tra STT`, `Kiểm tra Embedding` & Duplicate Latency Fix | Update presets (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`, `gemini-2.5-flash`, `openrouter/free`, `gemini-embedding-001`), add `Kiểm tra STT` & `Kiểm tra Embedding` buttons, and avoid appending duplicate `(X ms)` in `renderTestBadge`. | Updated `MODEL_PRESETS` and embedding dropdown/fallback to `gemini-embedding-001` without overwriting DB; added `Kiểm tra STT` (`slot: "stt"`) and `Kiểm tra Embedding` (`slot: "embedding"`) buttons; updated `renderTestBadge` with `/\d+\s*ms/i.test(res.message)` guard. Live E2E confirmed green `Kết nối STT groq (whisper-large-v3) thành công. (645 ms)` and `Kết nối Embedding gemini (gemini-embedding-001) thành công (768 chiều). (678 ms)` with single latency suffixes. | PASS | [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx), [LiodAgentAndConfig.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/LiodAgentAndConfig.test.tsx) |
| AC-5 — Static Checks, Unit Tests, Zero `.font-mono`, & Web Container Build | `typecheck`, `lint`, `vitest`, `build` exit `0`; zero `.font-mono` in production UI; `corbenix-web` rebuilt & healthy on `:5173`. | Passed `typecheck`, `eslint --max-warnings 0`, Vitest (`4` files, `10 passed`), `vite build`, zero `.font-mono` in production source, and rebuilt `corbenix-web` cleanly on `:5173`. | PASS | Commands table below |
| AC-6 — Live Chromium E2E (`1440x900` & `390x844`) & PO Data Preservation | Live E2E against `:5173` + `:8000` with `T-022` API passes (`0` console/page/5xx errors, screenshots visually verified); preserve PO's saved `agent_configs` and clean up E2E chat/tasks. | Passed live Chromium E2E (`forbidden_config_writes: []`, `console_errors: []`, `page_errors: []`, `server_errors: []`) across AuthGate, BoardView, `LiodHubPopup` (chat tool trace + reload persistence + quick capture + approvals), `AgentConfigView` (`Kiểm tra STT` + `Kiểm tra Embedding`), and mobile `390x844`. Restored `tasks_end=7`, `chat_end=0`, and kept PO's saved `agent_configs` intact. | PASS | Scratch screenshots `t023-01`..`t023-06` visually verified |

## Changes / files
All edits strictly scoped within `T-023` allowed paths (`apps/web/**`, `ops/reports/T-023-dev.md`):
- Modified:
  - `apps/web/src/types/corbenix.ts`
  - `apps/web/src/api/client.ts`
  - `apps/web/src/api/hooks.ts`
  - `apps/web/src/components/AuthGate.tsx`
  - `apps/web/src/components/Sidebar.tsx`
  - `apps/web/src/components/BoardView.tsx`
  - `apps/web/src/components/AgentConfigView.tsx`
  - `apps/web/src/__tests__/Dashboard.test.tsx`
- Created:
  - `apps/web/src/hooks/useVoiceDictation.ts`
  - `apps/web/src/components/LiodHubPopup.tsx`
  - `apps/web/src/__tests__/LiodAgentAndConfig.test.tsx`
  - `ops/reports/T-023-dev.md`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows (`tsc`) | 0 | PASS | Zero TypeScript errors across `tsconfig.json` and `tsconfig.node.json` |
| `npm --prefix apps/web run lint` | Host Windows (`eslint --max-warnings 0`) | 0 | PASS | 0 warnings, 0 errors |
| `npm --prefix apps/web run test` | Host Windows (`vitest v3.2.7`) | 0 | PASS | `Test Files 4 passed (4)`, `Tests 10 passed (10)` (`LiodAgentAndConfig.test.tsx` 2/2, `Dashboard.test.tsx` 3/3, `Phase3DigestRag.test.tsx` 2/2, `Phase2WatcherMcp.test.tsx` 3/3) |
| `npm --prefix apps/web run build` | Host Windows (`vite v6.4.6`) | 0 | PASS | Built `dist/` and PWA `sw.js` cleanly |
| `Get-ChildItem ... Select-String -Pattern 'font-mono'` (excluding `__tests__`) | Host Windows | 0 | PASS | Zero matches in production frontend source |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt `corbenix-web` and started healthy on `http://localhost:5173` |
| `python ...\scratch\verify_t023.py` (`1440x900` & `390x844`) | Host Windows <-> Docker (`:5173` & `:8000`) | 0 | PASS | `trace_badges_found: 1`; STT test `"Kết nối STT groq (whisper-large-v3) thành công. (645 ms)"`; Embedding test `"Kết nối Embedding gemini (gemini-embedding-001) thành công (768 chiều). (678 ms)"`; `forbidden_config_writes: []`; `console_errors: []`; `page_errors: []`; `server_errors: []` |
| Post-E2E API verification | Host -> `127.0.0.1:8000` | 0 | PASS | `tasks_end=7`, `chat_end=0`, PO's saved `agent_configs` preserved (`gemini/gemini-4-hydrogen`, `embedding=gemini/text-embedding-004`, `stt=groq/whisper-large-v3`) |

## Limitations / notes
- Per PO data-safety requirements, the existing PostgreSQL `agent_configs` row was never overwritten (`forbidden_config_writes: []`). Because PO's saved DB row currently still holds `embedding_model="text-embedding-004"` (which returns Gemini HTTP 404 when tested), live E2E filled `"gemini-embedding-001"` in the UI input without saving before running `Kiểm tra Embedding`, confirming green `200 OK` (`768 chiều`, `678 ms`). Note for PO: updating `Mô hình Embedding` to `gemini-embedding-001` and clicking `Lưu cấu hình` in UI will persist that fix when ready.
- Live Web Speech mic dictation (`SpeechRecognition`) uses browser speech engine and was covered deterministically via `MockSpeechRecognition` in `LiodAgentAndConfig.test.tsx`; real keyboard submission, starter chips, reload persistence, and tool traces were tested against live `:5173` + `:8000`.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for `T-023` acceptance review and integrated `T-022` + `T-023` whole-branch QA handoff.
