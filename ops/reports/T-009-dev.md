# Task report — T-009 — DEV2
- Plan revision / contract version: `4` / `1.1`
- Lease generation / worker ID: `1` / `5e8459d6-d4cd-47c1-9118-dd597fd0da62`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / diff scope: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` (strictly `apps/web/**` — zero overlap with DEV1 `T-008` in `apps/api/**`)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T009-01 (`REQ-015`, `REQ-019`) | Retro-Parchment `#EFE6D2` + Cream Vellum `#FAF6EC` (`1.5px solid #C9B99B`) + Deep Forest Moss Sidebar `#334633` + Corbenic Castle banner (`/corbenic-banner.jpg`) + Corbenic Keep vignette (`/corbenic-keep-vignette.jpg`) + crest (`/corbenix-castle-mark.png`) + `/logo-corbenix-official.jpg` + `Corbenix · by Huynh Gia Han`; unified `Newsreader` (headings) + `Inter` (body & ALL `tabular-nums` numbers, zero `.font-mono`); exact 4 tabs (`Bảng việc`, `Trợ lý AI`, `Giám sát`, `Bảng tin`) | Verified pixel-clean `236px` Deep Forest Moss sidebar with cream active pill, top Corbenic banner behind greeting/date & `AuthGate` lockup, bottom framed Keep vignette + footer, zero `.font-mono` DOM usage, zero banned jargon, and all 4 tabs rendered without clipping after polish pass | PASS | `tailwind.config.ts`, `index.css`, `Sidebar.tsx`, `AuthGate.tsx`, `Dashboard.test.tsx`, `final_step_16.png` |
| AC-T009-02 (`WBR-01`, `WBR-02`) | Unified `Bảng việc` Trello Board: `"Xả nhanh khi rối"` Brain-Dump (`POST /inbox/capture`), inline `Chờ duyệt` approve/reject (shown only when >0), filter bar + search + conditional alert badge, 4 draggable Trello columns (`Ưu tiên hôm nay`, `Cần làm`, `Đang làm`, `Đã xong`) persisting across `F5`, inline `+ Thêm thẻ`, inline title edit, Card Detail Modal (`Tài liệu liên quan` with safe `http(s)://` check `WBR-01`, `Xem tin nhắn gốc`, delete confirm, omitted null `first_step` per `WBR-02`), toggleable `Tin nhanh` widget (`localStorage`) | All board features implemented cleanly (`BoardView.tsx`, `CardDetailModal.tsx`), `WBR-01` & `WBR-02` verified in Vitest (`3/3`) AND live `1440x900` E2E against live `T-008` `:8000` API (drag-and-drop `Đang làm` -> `Cần làm` `PATCH 200` persisted across `F5`, inline `+ Thêm thẻ` `POST 201`, inline title edit `PATCH 200`, context attachment, Brain-Dump -> `Xem tin nhắn gốc`, `Chờ duyệt` approval, `Tin nhanh: Bật` persistence) | PASS | `BoardView.tsx`, `CardDetailModal.tsx`, `utils/format.ts`, `Dashboard.test.tsx`, browser subagents `436cc0bd...` & `656ec6cc...`, `final_step_16.png` |
| AC-T009-03 (Contract v1.1) | `Trợ lý AI` (`GET/PUT /api/v1/agent-config`, `POST /test-connection`), masked API keys preserved when omitted, backup failover add/reorder/toggle/test & persistence across `F5`; streamlined `Giám sát` removing total token KPI & showing per-record `Token vào / ra`; `Bảng tin` X/Twitter handle manager & Phase-3 preview cards | Implemented full `AgentConfigView.tsx`, streamlined 3-KPI `MonitorView.tsx` + `Token vào / ra` table, and `DigestView.tsx`; verified live save/failover/masking/reload persistence on `:8000`, `46` live Postgres trace rows with per-record `tokens_in / tokens_out` (`0` `.font-mono`, zero total-token KPI), and `Bảng tin` handle/filter management | PASS | `AgentConfigView.tsx`, `MonitorView.tsx`, `DigestView.tsx`, `api/{client,hooks}.ts`, `types/corbenix.ts`, browser subagent `436cc0bd...` |
| AC-T009-04 | `typecheck`, `lint`, `test`, `build` exit `0`; `corbenix-web` rebuilt healthy; live `1440x900` E2E verified with `0` console errors & `0` unexpected 4xx/5xx, screenshots visually inspected | Rebuilt `corbenix-web` (`index-CsUTX0Mt.js`, `index-Ba9ljJ0z.css`) healthy on `:5173`, all 4 checks exited `0`, both live browser passes (`436cc0bd...` full 4-tab E2E + `656ec6cc...` post-polish verification) recorded `0` console errors & `0` HTTP `>= 400` errors, screenshots read directly | PASS | `task-955`, `task-974`, `final_step_16.png` |

## Changes / files
- **Modified (`apps/web/**` exclusive scope):**
  - `apps/web/tailwind.config.ts`, `apps/web/index.html`, `apps/web/src/index.css` (Retro-Parchment `#EFE6D2`, Cream `#FAF6EC`, Forest Moss `#334633`, Image-1 semantic tones, `Newsreader` headings + unified `Inter tabular-nums`)
  - `apps/web/src/types/corbenix.ts`, `apps/web/src/api/client.ts`, `apps/web/src/api/hooks.ts`, `apps/web/src/utils/format.ts` (Contract v1.1 `in_progress`, `agent-config` API, per-record trace tokens, `isSafeHttpUrl` `WBR-01`)
  - `apps/web/src/components/{AreaBadge,AuthGate,Sidebar,DeleteConfirmModal,RawProvenanceDrawer,RhythmPreviewModal}.tsx`
  - `apps/web/src/App.tsx` & `apps/web/src/__tests__/Dashboard.test.tsx`
- **Added (`apps/web/src/components/`):**
  - `apps/web/src/components/BoardView.tsx`
  - `apps/web/src/components/CardDetailModal.tsx`
  - `apps/web/src/components/AgentConfigView.tsx`
  - `apps/web/src/components/MonitorView.tsx`
  - `apps/web/src/components/DigestView.tsx`
- **Removed superseded T-005B views/modals:**
  - `apps/web/src/components/{TodayView,AllTasksView,ApprovalsView,AgentsStationView,TelemetryView,TaskActionButtons,TaskModal,ContextItemModal}.tsx`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows Node v22.18.0 | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` (`task-955`) |
| `npm --prefix apps/web run lint` | Host Windows Node v22.18.0 | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` (`task-955`) |
| `npm --prefix apps/web run test` | Host Windows Node v22.18.0 | 0 | PASS | `vitest run --passWithNoTests`: `1 passed`, `3 passed (3)` (`task-955`) |
| `npm --prefix apps/web run build` | Host Windows Node v22.18.0 | 0 | PASS | `dist/assets/index-CsUTX0Mt.js`, `dist/assets/index-Ba9ljJ0z.css`, `dist/sw.js` (`task-955`) |
| `docker compose up -d --no-deps --build web` | Host Windows + Docker | 0 | PASS | `corbenix-web` healthy on `:5173` without disrupting `api`/`postgres` (`task-955`, `task-974`) |
| `python scripts/seed_demo.py --reset` (after resetting `agent_configs`) | Host Python + Postgres | 0 | PASS | Seeded clean demo workspace (`tasks=7`, `pending_approvals=1`, `agent_configs=1`) ready for PO live review (`task-974`) |

## Findings (BUG-ID, severity, repro, expected/actual)
- **Resolved during live screenshot audit:**
  1. Initial `AuthGate.tsx` banner `<img>` lacked `absolute inset-0`, clipping logo/title below header `h-24` — fixed with `absolute inset-0 pointer-events-none` and `h-28`.
  2. Tightened column headers in `BoardView.tsx` (`Ưu tiên hôm nay`, `Tin nhanh` widget header) and sidebar plaque subtitle (`Trợ lý cá nhân`) so zero ellipsis truncation occurs when `Tin nhanh: Bật` is active at `1440px`.
  3. Removed duplicate `+` sign before `<Plus />` icon on `Thêm nguồn dự phòng`, `Thêm thẻ`, and `Gắn tài liệu`.
- None unresolved.

## Limitations / risk / unresolved items
- **Live provider execution:** Tested offline `StubProvider` + masked key storage in live browser; real external Gemini/Groq ping & failover occur once real API keys are entered in `Trợ lý AI` / `.env`.
- **Workbox PWA reload note:** If an older PWA Service Worker is cached in browser, one reload activates the new `index-CsUTX0Mt.js` bundle.
- **Seeded demo state:** Left clean demo state (`7` open tasks, `1` pending approval, default `agent_configs`) populated via `scripts/seed_demo.py --reset` so PO can inspect `http://localhost:5173/` immediately.

## Browser verification (affected UI)
- **Host-verified `BROWSER_HOST_FACTS` (Pass 1 — full 4-tab E2E `436cc0bd-a7c8-42d9-a9e2-45973c6d6526`):**
  - `visited_origins: http://localhost:5173` | `blocked_origins: none` | `latest_screenshot: .../436cc0bd-a7c8-42d9-a9e2-45973c6d6526/final_step_45.png`
  - Verified AuthGate lock/unlock, `Bảng việc` (Drag-and-Drop `Đang làm` -> `Cần làm` + `F5` reload persistence, `+ Thêm thẻ`, inline title edit, `CardDetailModal` + context attachment, Brain-Dump -> `Xem tin nhắn gốc`, `Chờ duyệt` approve, `Tin nhanh` toggle + persistence), `Trợ lý AI` (`test-connection`, backup provider key masking `gsk_••••345`, custom instructions reload persistence), `Giám sát` (3 KPI cards, no total-token card, 46 per-record trace rows with `tokens_in / tokens_out`), `Bảng tin` (`@levelsio` add, filter toggles, 3 preview cards), `0` console errors, `0` HTTP `>= 400`.
- **Host-verified `BROWSER_HOST_FACTS` (Pass 2 — post-visual-fix verification `656ec6cc-ea1d-4017-b445-8ba82b92a419`):**
  - `visited_origins: http://localhost:5173` | `blocked_origins: none` | `latest_screenshot: C:/Users/huynh/.gemini/antigravity/brain/5e8459d6-d4cd-47c1-9118-dd597fd0da62/browser_evidence/656ec6cc-ea1d-4017-b445-8ba82b92a419/final_step_16.png`
  - Verified updated bundle `index-CsUTX0Mt.js` / `index-Ba9ljJ0z.css`, `AuthGate` crest/title positioned cleanly over `/corbenic-banner.jpg`, zero truncation on `Trợ lý cá nhân`, `Ưu tiên hôm nay`, `Tin nhanh · Phase 3`, clean single `+` button on `Trợ lý AI`, `0` console errors, `0` HTTP `>= 400`. Visually inspected screenshots via `read_file`.
