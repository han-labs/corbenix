# Task report — T-011 — DEV2
- Plan revision / contract version: `5` / `1.2`
- Lease generation / correlation ID: `1` / `assign-t011-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / commit or diff reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase1-corbenix-core` (base `9cec793` + scoped `T-011` working-tree changes in `apps/web/src/**`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Sidebar order & minimal footer | Exact 4-tab order: `1. Bảng việc`, `2. Trợ lý AI`, `3. Bảng tin`, `4. Giám sát`; bottom castle vignette (`corbenic-keep-vignette.jpg`) completely removed; clean minimal footer (`Khóa phiên` + `Corbenix · by Huynh Gia Han`). | Updated `AppView` in `corbenix.ts` and `NAV_ITEMS` + footer in `Sidebar.tsx`; removed `corbenic-keep-vignette.jpg` completely while keeping AuthGate vignette and Board banner intact. | PASS | [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx), [corbenix.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/types/corbenix.ts#L1-L3), `01-tab1-board.png` |
| AC-2 — Tab 1 `Bảng việc` & Right Book-Bookmark Drawers | Trello 4-column board directly below banner + filter bar; Quick Capture (`Nhập nhanh`) and Pending Approvals (`Chờ duyệt` + badge) in 2 right-edge book-bookmark slide-over drawers; omit `Gợi ý bước đầu (2–5 phút)`, `Chạm để mở`, `Xả nhanh khi rối`, and verbose approval subtitle; live `Tin nhanh` widget backed by `GET /api/v1/digest` clicking straight into `DigestReaderModal`. | Refactored `BoardView.tsx` & `CardDetailModal.tsx`; placed right-edge book-bookmark buttons cleanly at `bottom-8 right-0` (fixing initial `top-48` overlap over column 4 header badge) with slide-over drawers; removed noisy copy/fields; wired `useDigestFeedQuery` into `Tin nhanh` widget and `DigestReaderModal` in `App.tsx`. | PASS | [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx), [CardDetailModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/CardDetailModal.tsx), [App.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/App.tsx), `01-tab1-board.png`, `02-drawer-quick-capture.png`, `03-drawer-approvals.png` |
| AC-3 — Tab 2 `Trợ lý AI` Single-Card Tabbed Config + Sandbox Test | Consolidate all AI settings into ONE cohesive cream-vellum card with 4 horizontal sub-tabs (`Mô hình chính`, `Dự phòng`, `Hành vi & Lịch`, `Kiểm tra nhanh`), supporting `/test-connection` + `POST /api/v1/agent-config/sandbox-test`, and single `Lưu cấu hình` footer. | Refactored `AgentConfigView.tsx` into one `codex-card` `form#agent-config-form` with `tablist` (`Mục cấu hình trợ lý AI`), wired `useSandboxTestAgentMutation` (`POST /api/v1/agent-config/sandbox-test`), and verified both connection check and live stub sandbox run (`70 ms`). | PASS | [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx), [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts), `04-tab2-agent-config.png`, `05-tab2-sandbox-test.png` |
| AC-4 — Tab 3 `Bảng tin` Daily Reader + Collapsible Config | Position #3; top collapsible source config toggled via `Cấu hình nguồn tin`; daily feed powered by `GET /api/v1/digest` (latest default, 7-day date pills, `Đã lưu (N)` filter, note `Tin chưa lưu tự dọn sau 7 ngày`, `Điểm cốt lõi`, `Lưu`/`Đã lưu` via `POST /api/v1/digest/{id}/toggle-save`, `Đọc nhanh` / `DigestReaderModal` + `POST /api/v1/digest/{id}/mark-read`, `isSafeHttpUrl` guard on `Đọc bài gốc`). | Created `DigestReaderModal.tsx`, rewrote `DigestView.tsx` with collapsible source panel (`corbenix_digest_prefs_v1`), 7-day pills (`formatVnShortDate`), saved toggle persisted across page reload in PostgreSQL, and safe external URL guard. | PASS | [DigestView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/DigestView.tsx), [DigestReaderModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/DigestReaderModal.tsx), [format.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/utils/format.ts), `06-tab3-digest-feed.png`, `07-tab3-digest-reader.png` |
| AC-5 — Tab 4 `Giám sát` Compact Header + Collapsible 15-Row Monitor | Position #4; compact toggleable summary header highlighting monthly cost vs budget and alerts only; collapsible accordion `Lịch sử hoạt động` displaying 15 newest records per page via `GET /api/v1/telemetry/traces/paged?page=...&page_size=15` with `Trang trước`/`Trang sau` pagination and `Token vào / ra` in `Inter tabular-nums`. | Rewrote `MonitorView.tsx` with compact summary header (`Chi tiết chỉ số` expand/collapse toggle) + collapsed-by-default `Lịch sử hoạt động` accordion showing `PAGE_SIZE = 15` rows with `tabular-nums`, `Trang trước`/`Trang sau` controls, and zero `.font-mono`. | PASS | [MonitorView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/MonitorView.tsx), `08-tab4-monitor-accordion.png` |
| AC-6 — Quality, Tests, Rebuild & Live Browser Verification | `typecheck`, `lint`, Vitest, Vite build exit `0`; zero `.font-mono` & zero banned UI jargon; `corbenix-web` rebuilt; live browser verification across all tabs, drawers & responsive viewport; seeded demo workspace restored cleanly. | All static checks + 3/3 Vitest tests passed after final edit; `corbenix-web` rebuilt cleanly (`index-CGHnUeAt.js`); built-in `browser` subagent `aa5afade-1611-4ebd-bf22-c4f86f4c2e07` failed (`conversation is not open in any Hub window`), so live E2E + `1440x900` / `390x844` visual verification was run via headless `py-playwright` Chromium against `http://localhost:5173` and all PNG screenshots were inspected via `read_file`; `seed_demo.py --reset` restored clean demo state. | PASS (with disclosure) | [Dashboard.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/Dashboard.test.tsx), commands & screenshot summary below |

## Changes / files
All edits strictly scoped inside `apps/web/src/**`:
- Modified:
  - `apps/web/src/types/corbenix.ts` (Contract v1.2 types + updated `AppView` order)
  - `apps/web/src/api/client.ts` (`getTelemetryTracesPaged`, `sandboxTestAgent`, `getDigestFeed`, `toggleDigestSave`, `markDigestRead`)
  - `apps/web/src/api/hooks.ts` (`useTelemetryTracesPagedQuery`, `useSandboxTestAgentMutation`, `useDigestFeedQuery`, `useToggleDigestSaveMutation`, `useMarkDigestReadMutation`)
  - `apps/web/src/utils/format.ts` (`formatVnShortDate`)
  - `apps/web/src/components/Sidebar.tsx` (removed castle vignette, updated 4-tab order, minimal footer)
  - `apps/web/src/components/BoardView.tsx` (board-first Trello layout, 2 right-edge book-bookmark tabs & slide-over drawers, removed noisy copy, live `Tin nhanh` widget)
  - `apps/web/src/components/CardDetailModal.tsx` (removed `Gợi ý bước đầu (2–5 phút)`)
  - `apps/web/src/components/AgentConfigView.tsx` (1-card 4-subtab AI config + `/sandbox-test`)
  - `apps/web/src/components/DigestView.tsx` (collapsible source config + live daily digest cards & filters)
  - `apps/web/src/components/MonitorView.tsx` (compact toggleable summary header + collapsible 15-row paginated accordion)
  - `apps/web/src/App.tsx` (wired `DigestReaderModal`, digest mutations, and updated view tab order)
  - `apps/web/src/__tests__/Dashboard.test.tsx` (updated full Wave 5 unit & UI test suite)
- Added:
  - `apps/web/src/components/DigestReaderModal.tsx`
- Confirmed zero DEV2 changes in `apps/api/**`, `scripts/**`, `docker-compose.yml`, or `docs/**`.

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` |
| `npm --prefix apps/web run lint` | Host Windows | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` (0 warnings) |
| `npm --prefix apps/web run test` | Host Windows | 0 | PASS | `3 passed (3)` in `Dashboard.test.tsx` (`vitest run --passWithNoTests`) |
| `npm --prefix apps/web run build` | Host Windows | 0 | PASS | Vite production bundle + PWA SW generated cleanly |
| `Get-ChildItem apps\web\src -Recurse \| Select-String "font-mono"` | Host Windows | 0 | PASS | 0 matches in source components (test assertion only) |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt `corbenix-web` (`dist/assets/index-CGHnUeAt.js`) & recreated healthy container |
| `python ...\scratch\verify_t011.py` (`py-playwright` headless Chromium) | Host -> `http://localhost:5173` + `:8000` | 0 | PASS | Verified AuthGate, exact 4-tab order, board-first Y=`236`, bookmark drawers, card detail modal, live `Tin nhanh` -> reader, 1-card AgentConfig + connection/sandbox tests, `Bảng tin` save persistence across reload + reader modal, `Giám sát` summary toggle + 15-row accordion (`monitor_rows_page1=15`), `1440x900` + `390x844` `overflowX=0`, `monoCount=0`, 0 console/page/5xx errors; inspected `01`–`09` PNGs via `read_file` |
| `python scripts/seed_demo.py --reset` | Host -> `localhost:8000` | 0 | PASS | Restored clean seeded demo state (`7` open tasks, `1` pending approval, `5` curated digest items, `1` saved) |

## Findings (self-caught & fixed)
- **Visual overlap defect on first screenshot pass (`01-tab1-board.png`):** Right-edge bookmark buttons placed initially at `top-48` overlapped the count badge (`0`) on column 4 (`Đã xong`). Repositioned bookmark rail cleanly to `bottom-8 right-0` in `BoardView.tsx`, rebuilt `corbenix-web`, re-ran static + Playwright checks, and verified in refreshed `01-tab1-board.png` + `09-mobile-board-390.png` that all 4 column headers render completely clear.
- No remaining open defects.

## Limitations / disclosures
- Built-in `browser` subagent (`aa5afade-1611-4ebd-bf22-c4f86f4c2e07`, `Model: "flash"`) failed before navigating with host error `"conversation is not open in any Hub window; please open this conversation in a Hub window and try again"` after the background host restart; no `BROWSER_HOST_FACTS` origins/screenshots were produced by `webview_browser`. Full end-to-end live verification and visual inspection were performed using headless Playwright Chromium (`verify_t011.py`) against the rebuilt Docker web + live API stack, with all screenshots visually inspected directly via `read_file`.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) to audit `T-011` + `T-010` together, complete Whole-Branch Review on `feat/phase1-corbenix-core`, and coordinate PO acceptance/commit.
