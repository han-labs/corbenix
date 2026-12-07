# Task report — T-013 — DEV2
- Plan revision / contract version: `1` / `1.3`
- Lease generation / correlation ID: `1` / `assign-t013-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / commit or diff reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase1-corbenix-core` (scoped `T-013` working-tree changes in `apps/web/**`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Compact `CardDetailModal` Actions | Shorten buttons to `Xóa`, `Đóng`, `Lưu` (`Đang lưu...` while submitting) on the exact same horizontal row as `Đánh dấu quan trọng` (plus optional `Đã rà soát tin hộp thư` & `Tin nhắn gốc`); remove separate redundant bottom bar. | Updated modal width to `max-w-3xl`, aligned shared row with `sm:flex-nowrap`, removed bottom action bar. Verified inline `y_diff = 6.0 px` in Chromium `1440x900` and visually inspected `03-card-detail-modal.png`. | PASS | [CardDetailModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/CardDetailModal.tsx), `03-card-detail-modal.png` |
| AC-2 — Minimal `AuthGate` & matching `Sidebar` subtitle | `AuthGate` & `Sidebar` display `Personal AI Agent` directly under `Corbenix`; omit verbose intro/helper paragraphs on `AuthGate`, label `Mã truy cập`, CTA `Đăng nhập`. | Updated both components; verified live in `01-auth-gate.png` and `02-tab1-board.png`. | PASS | [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx), [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx), `01-auth-gate.png`, `02-tab1-board.png` |
| AC-3 — Equal-sized Bookmark Tabs + Voice & Enter Submit | `Nhập nhanh` and `Chờ duyệt` tabs have equal width & height; `Nhập nhanh` drawer adds Web Speech API `Giọng nói` toggle (`vi-VN`, honest unsupported fallback) + `Enter` submit (`Shift+Enter` newline). | Set both bookmark buttons to `w-[164px] h-[44px] whitespace-nowrap justify-between` (`164x44 px` verified by Chromium bounding box); implemented typed `SpeechRecognition` voice capture + `Shift+Enter` newline + `Enter` capture inside `BoardView.tsx`. | PASS | [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx), `02-tab1-board.png`, `04-quick-capture-voice.png` |
| AC-4 — Unified 4-Tab `Trợ lý AI` + Telegram & Tools | 1 cohesive card with 4 sub-tabs: `Mô hình & API` (primary + compact backup + collapsible STT/Embedding), `Hành vi & Lịch` (obsolete 2–5 min toggle omitted from UI), `Kết nối & Công cụ` (Telegram quick config + `Kiểm tra Telegram` + `tool_integrations` manager), `Kiểm tra nhanh`. | Refactored `AgentConfigView.tsx` and verified `PUT /api/v1/agent-config`, `POST /api/v1/agent-config/test-telegram`, `isSafeHttpUrl` custom tool guard, and Sandbox test in Vitest + live browser. | PASS | [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx), `05-tab2-models-api.png`, `06-tab2-integrations.png` |
| AC-5 — `Giám sát` AI Surfaces Monitor | Compact clickable `Các vùng dùng AI trong hệ thống` backed by `GET /api/v1/telemetry/ai-surfaces`, collapsed essentials by default, expanding stats + `Cấu hình` jump to `Trợ lý AI` on click; bottom 15-row accordion retained. | Updated `MonitorView.tsx` and wired `onOpenAgentConfig` in `App.tsx`; verified all 6 surfaces from live `:8000` API, click-to-expand metrics, `Cấu hình` tab jump, and collapsed 15-row table. | PASS | [MonitorView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/MonitorView.tsx), [App.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/App.tsx), `08-tab4-ai-surfaces.png`, `final_step_48.png` |
| AC-6 — Decluttered 3-Day `Bảng tin` | Remove colored category chips and nested `Điểm cốt lõi` box from grid cards (kept in `DigestReaderModal`); update retention copy to 3 days (`feed?.retention_days ?? 3`). | Decluttered `DigestView.tsx` cards (`Nguồn · ngày` + `Lưu`/`Đã lưu`, 2-line title/summary, `Đọc nhanh` + external icon) and updated retention wording to `Tin chưa lưu tự xóa sau 3 ngày`; verified takeaways remain inside `DigestReaderModal`. | PASS | [DigestView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/DigestView.tsx), `07-tab3-digest-3d.png` |
| AC-7 — Contract v1.3, Static Checks, PWA Cache Fix, Rebuild & Live Browser E2E | `typecheck`, `lint`, Vitest, `vite build` exit `0`; zero `.font-mono`; `corbenix-web` rebuilt; live browser E2E against `T-012` `:8000` endpoints + screenshots verified. | Updated `corbenix.ts`, `client.ts`, `hooks.ts`, plus fixed stale PWA SW updates via `main.tsx` (`controllerchange` auto-reload), `vite.config.ts` (`skipWaiting`/`clientsClaim`), and `Dockerfile` (`Cache-Control: no-cache` on `index.html`). All checks exited `0` after final edit; verified live via both `browser` subagent (`9d0fcb08-f37a-4d3e-9183-9d7d5ff90924`, host-observed `http://localhost:5173` & `final_step_48.png`) and Playwright Chromium (`verify_t013.py` on final bundle `/assets/index-CfE2z0H0.js` across `1440x900` & `390x844`, `0` console/page/5xx errors); demo state reset via `seed_demo.py --reset`. | PASS | [corbenix.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/types/corbenix.ts), [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts), [Dashboard.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/Dashboard.test.tsx) |

## Changes / files
All edits strictly scoped inside `apps/web/**`:
- `apps/web/src/types/corbenix.ts` (Contract v1.3 `ToolIntegrationItem`, `telegram_*`, `TelegramTest*`, `AiSurface*`)
- `apps/web/src/api/client.ts` (`testTelegram`, `getAiSurfaces`)
- `apps/web/src/api/hooks.ts` (`useTestTelegramMutation`, `useAiSurfacesQuery`, cache invalidation)
- `apps/web/src/components/AuthGate.tsx` (minimal login card + `Personal AI Agent`)
- `apps/web/src/components/Sidebar.tsx` (`Personal AI Agent` subtitle)
- `apps/web/src/components/CardDetailModal.tsx` (`max-w-3xl`, `Xóa`/`Đóng`/`Lưu` inline row with `Đánh dấu quan trọng`)
- `apps/web/src/components/BoardView.tsx` (`164x44` equal bookmark buttons, Web Speech API `Giọng nói` capture, `Enter` submit / `Shift+Enter` newline)
- `apps/web/src/components/AgentConfigView.tsx` (4 unified sub-tabs, Telegram quick config + test, `tool_integrations` manager + WBR-01 URL guard)
- `apps/web/src/components/DigestView.tsx` (decluttered grid cards + 3-day retention copy)
- `apps/web/src/components/MonitorView.tsx` (clickable `Các vùng dùng AI trong hệ thống` + expand-on-click metrics + `Cấu hình` jump)
- `apps/web/src/App.tsx` (wired `MonitorView` `onOpenAgentConfig`)
- `apps/web/src/main.tsx`, `apps/web/vite.config.ts`, `apps/web/Dockerfile` (PWA SW `skipWaiting`/`clientsClaim` + `controllerchange` single reload + `no-cache` on `index.html`)
- `apps/web/src/__tests__/Dashboard.test.tsx` (Wave 6 T-013 unit & interaction coverage)

## Commands and observed results (post-final-edit)
| Command / Tool | Environment | Exit / Status | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` |
| `npm --prefix apps/web run lint` | Host Windows | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` |
| `npm --prefix apps/web run test` | Host Windows | 0 | PASS | `3 passed (3)` in `Dashboard.test.tsx` |
| `npm --prefix apps/web run build` | Host Windows | 0 | PASS | Production Vite + PWA build succeeded |
| `Get-ChildItem apps\web\src -Recurse \| Select-String "font-mono"` | Host Windows | 0 | PASS | 0 matches in source components (test assertion only) |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt `corbenix-web` (`index-CfE2z0H0.js`, `index-BCxcyqZr.css`) healthy on `:5173` |
| `verify_t013.py` (`py-playwright` Chromium) | Host -> `http://localhost:5173` + `:8000` | 0 | PASS | Verified bundle `index-CfE2z0H0.js`, equal bookmark boxes (`164x44`), inline `CardDetailModal` row (`y_diff=6.0px`), voice & Enter/Shift+Enter capture, 4-tab `AgentConfig` + Telegram test, decluttered 3-day `Digest`, 6 `AI Surfaces` + jump button, `overflowX=0` at `1440x900` & `390x844`, `monoCount=0`, `0` console/page/5xx errors; `01`–`09` PNGs inspected via `read_file` |
| `browser` subagent (`9d0fcb08-f37a-4d3e-9183-9d7d5ff90924`, `Model: "flash"`) | Built-in Webview -> `http://localhost:5173` | `COMPLETED` | PASS | Host facts confirmed `visited_origins: http://localhost:5173` & `final_step_48.png` (inspected via `read_file`); verified persistent browser transitioned across SW update cleanly and exercised AuthGate -> Board -> AgentConfig -> Digest -> Monitor (`Các vùng dùng AI` -> `Cấu hình` jump) |
| `python scripts/seed_demo.py --reset` | Host -> `localhost:8000` | 0 | PASS | Restored clean seeded demo DB (`7` open tasks, `1` overload day, `1` pending approval, `4` digest items with `1` saved across 3-day window) |

## Self-caught issues fixed during T-013
1. **Stale PWA Service Worker cache across deploys:** Detected via `browser` subagent (`9d0fcb08`) initially receiving prior Wave 5 SW HTML; resolved in `apps/web/src/main.tsx`, `vite.config.ts`, and `apps/web/Dockerfile` (`no-cache` on `index.html`, `skipWaiting`/`clientsClaim`, single `controllerchange` reload).
2. **`CardDetailModal` row wrapping with optional inbox flags & bookmark badge line wrapping:** Caught by real `bounding_box()` check + screenshot visual inspection (`02-tab1-board.png`); widened modal to `max-w-3xl` with `sm:flex-nowrap` (`y_diff=6.0px`) and widened equal bookmark buttons to `w-[164px] h-[44px] whitespace-nowrap`.
3. **Timing nuance on `verify_t013.py` modal coordinate check:** Note `9d0fcb08` loaded the interim Wave 6 build `index-CCM7__Ph.js` (`156x44px` bookmark snapshot before reloading into `index-CfE2z0H0.js`); final bundle `/assets/index-CfE2z0H0.js` with `164x44px` + inline `CardDetailModal` fix was verified directly via Playwright Chromium `verify_t013.py` and screenshot inspection (`02`, `03`).

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for integrated Wave 6 (`T-012` + `T-013`) audit, Whole-Branch Review, and PO acceptance.
