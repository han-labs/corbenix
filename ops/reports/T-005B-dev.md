# Task report — T-005B — DEV2
- Plan revision / contract version: `3` / `1.0`
- Lease generation / worker ID: `1` / `5e8459d6-d4cd-47c1-9118-dd597fd0da62`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / diff reference: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` | base `f665515` (exclusive `apps/web/**` scope only; zero overlap with `T-004` in `apps/api/**`)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T005B-01 (`REQ-015`, `REQ-019`) | Desktop-first (`1280px–1440px`) Medieval–Vintage Left Castle-Slate Sidebar (`240px`, `#3A3A44`) + Warm Parchment Canvas (`#F4EFE3`), antique gold (`#C49B55`/`#A67C37`/`#855814`), ivory cards (`#FCF9F2`), aged-bronze borders (`#D6CBB8`), `Newsreader`/`Inter` (>=14px body, 16px titles)/`JetBrains Mono` (`tabular-nums`), official crest, zero emojis, `Corbenix · by Huynh Gia Han`, 100% plain Vietnamese with ZERO banned jargon (`Watchdog`, `Telemetry`, `Tier 1`, `Tier 2`, `HITL`, `Raw Provenance`, `Rhythm Preview`, `Context Pack`, `CORBENIX_API_TOKEN`) | Verified Castle-Slate `240x900` sidebar + Parchment workspace on `1440x900`, contrast-safe `#855814` gold-ink (`5.87:1` on `#FEF9EC`) & `#E0BA73`/`#F4F0E8` on `#3A3A44` (`>=6.1:1`), Vitest jargon guard (`BANNED_JARGON`), static grep confirming zero banned terms in visible UI copy, zero UI emojis (Lucide SVG only), and `Corbenix · by Huynh Gia Han` footer on AuthGate & sidebar | PASS | `apps/web/tailwind.config.ts`, `apps/web/src/index.css`, `apps/web/src/components/{Sidebar,AuthGate}.tsx`, `Dashboard.test.tsx`, `final_step_17.png` |
| AC-T005B-02 (`REQ-015`, `REQ-019`) | 5 sidebar items (`Hôm nay`, `Tất cả việc`, `Chờ duyệt` with badge only when >0, `Trạm tác tử`, `Thống kê`), `Khóa phiên`, Hero 1-line Quick-Add (`POST /api/v1/tasks` on Enter + AI mode pill with graceful fallback), conditional Alert Strip hidden when empty, max 3 priority cards with 1-click done checkbox & labeled actions & `Gợi ý bước đầu (2–5 phút)` & `Tài liệu liên quan`, 4-Area overview jump to filtered `Tất cả việc`, `+ Thêm tài liệu ngữ cảnh` modal (`POST /api/v1/context-items`), `Đã xong` filter (`GET /api/v1/tasks`), `Chờ duyệt`, `Trạm tác tử` calm standby, `Thống kê` vs $5 budget, `Xem tin nhắn gốc` with blob cleanup, `Tóm tắt ngày` modal, live E2E at `:5173`/`:8000` with clean DB | All 5 views and interactive journeys implemented cleanly and verified in Vitest (`3/3`) AND live in browser against running FastAPI `:8000` + PostgreSQL with persistence across reload (`F5`), zero console/5xx errors, non-overlapping header layout verified after `.manuscript-divider` fix, and disposable DB test rows cleaned (`0` tasks, `0` context_items, `0` agent_traces) | PASS | `apps/web/src/components/*`, `apps/web/src/api/*`, `Dashboard.test.tsx` (`3 passed`), `task-693`, browser subagents `fa8afd73-6a9a-4f2d-b7cf-deb391a5d203` & `a0d9d305-7813-4e46-b01d-792ebfaba6d3`, `final_step_17.png` |

## Changes / files
- **Modified (strictly within `T-005B` Allowed paths):**
  - `apps/web/tailwind.config.ts` (refined Castle Slate `#3A3A44`, Parchment `#F4EFE3`, Warm Ivory `#FCF9F2`, Aged Bronze `#D6CBB8`, Antique Gold `#C49B55`/`#A67C37`/`#855814`, Crimson Wax `#8E2A2A`, Forest Verdigris `#255E49`, readable dark-surface sidebar tokens)
  - `apps/web/index.html` (updated `#3A3A44` theme color and plain Vietnamese page metadata)
  - `apps/web/src/index.css` (base parchment readability, `manuscript-divider` double-rule header border, `.ivory-card`)
  - `apps/web/src/types/corbenix.ts` (added `AppView` and `ContextItemCreateInput`)
  - `apps/web/src/api/client.ts` (added `createContextItem`, updated `searchContextItems` optional query, plain Vietnamese user-facing error copy)
  - `apps/web/src/api/hooks.ts` (added `useTasksQuery`, `useContextItemsQuery`, `useCreateContextItemMutation`)
  - `apps/web/src/utils/format.ts` (plain Vietnamese greetings, full date, relative deadlines, source channels, and approval action labels)
  - `apps/web/src/components/{AuthGate,TaskActionButtons,TaskModal,DeleteConfirmModal,RawProvenanceDrawer,RhythmPreviewModal,TelemetryView}.tsx` (overhauled into calm Medieval–Vintage Vietnamese UX with zero jargon, >=14px readability, accessible focus/alerts, and preserved `URL.revokeObjectURL` cleanup)
  - `apps/web/src/App.tsx` (sidebar-shell orchestration across the 5 views and modals)
  - `apps/web/src/__tests__/Dashboard.test.tsx` (updated RTL/Vitest suite covering banned-jargon assertions, AuthGate, Hero Quick-Add + AI 404 fallback, conditional alerts, 4-area jump to filtered `Tất cả việc`, `Đã xong`, `ContextItemModal`, `Chờ duyệt`, `Trạm tác tử`, `Thống kê`, `Tóm tắt ngày`, and image blob cleanup)
- **Added (`apps/web/src/components/**`):**
  - `apps/web/src/components/AreaBadge.tsx`
  - `apps/web/src/components/Sidebar.tsx`
  - `apps/web/src/components/TodayView.tsx`
  - `apps/web/src/components/AllTasksView.tsx`
  - `apps/web/src/components/ApprovalsView.tsx`
  - `apps/web/src/components/AgentsStationView.tsx`
  - `apps/web/src/components/ContextItemModal.tsx`
- **Removed obsolete T-005 zone components:**
  - `apps/web/src/components/AlertsRhythmZone.tsx`
  - `apps/web/src/components/Tier1DeskZone.tsx`
  - `apps/web/src/components/Tier2LedgerZone.tsx`
  - `apps/web/src/components/WatchdogZone.tsx`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows Node v22.18.0 | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` (`task-693`) |
| `npm --prefix apps/web run lint` | Host Windows Node v22.18.0 | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` (`task-693`) |
| `npm --prefix apps/web run test` | Host Windows Node v22.18.0 | 0 | PASS | `vitest run --passWithNoTests`: `1 passed`, `3 passed (3)` (`task-693`) |
| `npm --prefix apps/web run build` | Host Windows Node v22.18.0 | 0 | PASS | `dist/manifest.webmanifest` (`0.51 kB`), `dist/assets/index-Df5q8MlX.js`, `dist/sw.js` (`task-693`) |
| `docker compose up -d --no-deps --build web` | Host Windows + Docker | 0 | PASS | `corbenix-web` healthy on `:5173` without disrupting `api`/`postgres` (`task-693`) |
| `docker compose exec -T postgres psql ...` (DB cleanup & check) | Host Windows + Postgres container | 0 | PASS | Deleted 1 disposable test context item + 7 memory trace rows; verified `tasks=0, context_items=0, agent_traces=0` |

## Findings (BUG-ID, severity, repro, expected/actual)
- **Resolved during live browser verification:** Visual inspection of initial browser screenshot showed `.manuscript-divider` having `height: 4px` on `<header>`, which caused `<header>` to clip/overlap the KPI cards in `Thống kê`. Fixed cleanly in `apps/web/src/index.css` (`border-bottom: 3px double #d6cbb8` without fixed height) plus refined card 4 alignment in `TelemetryView.tsx`. Re-built (`task-693`) and verified zero overlap across all 5 views (`headerRect.bottom <= nextSiblingRect.top` with `24px–32px` gap).
- None unresolved in `apps/web/**`.

## Limitations / risk / unresolved items
- **Backend `/api/v1/rhythm/preview` copy (outside `apps/web/**` scope):** The modal UI chrome in `RhythmPreviewModal.tsx` uses plain Vietnamese (`Tóm tắt ngày`, `Buổi sáng (08:00)`, `Buổi tối (21:30)`), while the live `message_text` string returned from `apps/api/**` still emits `"Tầng 1"`/`"Tầng 2"`/`"HITL"`. Recommended minor follow-up in `apps/api/**` if PO also wants backend Telegram/preview copy normalized.
- **Workbox Service Worker cache note:** Repeat visits to `:5173` with a previously installed PWA Service Worker load the new `index-Df5q8MlX.js` bundle after a reload/SW update cycle.
- **Parallel tree note:** Pre-existing `apps/api/**` changes from `T-003`/parallel `T-004` present in the working tree were left completely untouched.

## Remaining work / next owner
- Independent G4/G5 QA review of `T-005B` by standalone **QA** / Coordinator.

## Browser verification (affected UI)
- **Host-verified `BROWSER_HOST_FACTS` (Pass 1 — full functional journey `fa8afd73-6a9a-4f2d-b7cf-deb391a5d203`):**
  - `visited_origins: http://localhost:5173`
  - `blocked_origins: none`
  - `latest_screenshot: C:/Users/huynh/.gemini/antigravity/brain/5e8459d6-d4cd-47c1-9118-dd597fd0da62/browser_evidence/fa8afd73-6a9a-4f2d-b7cf-deb391a5d203/final_step_33.png`
  - Verified AuthGate validation (`role="alert"` empty & 401 `invalid-secret`), unlock with local token (`HTTP 200`), Hero Quick-Add `Hoàn thiện giao diện T-005B` (`Học tập`, `Quan trọng` -> `POST /api/v1/tasks` `201`), reload persistence (`F5`), `Ghim`/`Sửa` (`first_step` updated -> `PATCH 200`), `Tóm tắt ngày` modal (`/api/v1/rhythm/preview` `200`), 4-area card jump to filtered `Tất cả việc`, `+ Thêm tài liệu ngữ cảnh` (`POST /api/v1/context-items` `201`), `Đang mở`/`Đã xong` filter, `Chờ duyệt` empty state, `Trạm tác tử` standby, `Thống kê` 4 KPI cards & trace table, task deletion via confirm modal (`DELETE 204`), `0` console errors, `0` uncaught page errors, `0` HTTP 5xx/unexpected 4xx errors.
- **Host-verified `BROWSER_HOST_FACTS` (Pass 2 — post CSS fix layout & overlap re-verification `a0d9d305-7813-4e46-b01d-792ebfaba6d3`):**
  - `visited_origins: http://localhost:5173`
  - `blocked_origins: none`
  - `latest_screenshot: C:/Users/huynh/.gemini/antigravity/brain/5e8459d6-d4cd-47c1-9118-dd597fd0da62/browser_evidence/a0d9d305-7813-4e46-b01d-792ebfaba6d3/final_step_17.png`
  - Verified updated bundle (`index-Df5q8MlX.js`, `index-8_nt1yC-.css`) on `1440x900`, `24px–32px` non-overlapping `<header>` gap across all 5 views (`Hôm nay`, `Tất cả việc`, `Chờ duyệt`, `Trạm tác tử`, `Thống kê`), unclipped `"Chào buổi tối"` heading, balanced 4 KPI cards on `Thống kê`, clean task deletion and `F5` reload confirmation (`Đang mở 0`), `0` console errors, `0` uncaught page errors, `0` HTTP 5xx/4xx errors.
  - Visually inspected `final_step_17.png` via `read_file`.
