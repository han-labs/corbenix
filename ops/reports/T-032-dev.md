# Task report — T-032 — DEV2
- Plan revision / contract version: `1` / `3.4` (Wave P3-8 Frontend polish)
- Lease generation / correlation ID: `1` / `lease-032-1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / scope reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase3-digest-rag-selfhost` (working-tree edits strictly scoped under `apps/web/**`, `ops/reports/T-032-dev.md`, `ops/messages/coordinator/**`; `apps/web/public/corbenic-login-bg.jpg` preserved intact)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Unified Brand `Corbenix - Personal Work Sanctuary` | `<title>Corbenix - Personal Work Sanctuary</title>` in `index.html`, matching PWA `manifest.name` (`#334633` / `#EFE6D2` + `"corbenic-login-bg.jpg"` in `includeAssets`), and `Personal Work Sanctuary` subtitle in `Sidebar.tsx` & `AuthGate.tsx`. | Updated [index.html](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/index.html), [vite.config.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/vite.config.ts), [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx), and [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx). Verified `<title>`, `/manifest.webmanifest`, and subtitle across Vitest & live Chromium E2E (`t032-01`..`t032-04`). | PASS | [index.html](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/index.html), [vite.config.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/vite.config.ts), [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx), [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx) |
| AC-2 — Full-Screen Corbenic Castle Login & Dignified Greeting | Render `/corbenic-login-bg.jpg` full-bleed with readability scrim, framed card (`lg:ml-auto lg:mr-[7%]` on desktop, centered mobile, redundant header strip removed), and greeting `Chào mừng chủ nhân của Corbenix trở lại.` | Implemented full-viewport `corbenic-login-bg.jpg` + `bg-gradient-to-r from-[#FAF6EC]/10 via-[#EFE6D2]/[0.22] to-[#EFE6D2]/[0.48]` + frosted ivory `codex-card` (`bg-ivory/[0.94] backdrop-blur-[6px]`) right-anchored at `x=857.9px` (`1440×900`) and centered at `390×844` in [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx). Verified `naturalWidth: 1376 > 0` and clean visual composition (`t032-01`, `t032-02`). | PASS | [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx), `t032-01-authgate-desktop.png`, `t032-02-authgate-mobile.png` |
| AC-3 — Copyright + Portfolio Footer ONLY on Login Page | Readable pill footer on `AuthGate.tsx`: `© 2026 Huynh Gia Han · Corbenix · Apache-2.0 · han-labs.github.io ↗` (`target="_blank" rel="noopener noreferrer"`). `Sidebar.tsx` stays minimal (`© 2026 Huynh Gia Han`, zero portfolio URL). | Added pill footer on [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx) and simplified [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx) footer to `© 2026 Huynh Gia Han`. Confirmed `han-labs.github.io` is present on `AuthGate` and absent across all logged-in views in Vitest and live E2E (`t032-03`, `t032-04`). | PASS | [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx), [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx), [Dashboard.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/Dashboard.test.tsx) |
| AC-4 — Replace All Legacy Agent Terms (`tác tử` / `tác nhân`) -> `Agent` / `agent` | Zero `tác tử\|tác nhân\|Digital Sanctuary\|Personal Command Hub\|font-mono` across `apps/web/**`; update `Sidebar`, `AgentStationView`, `BoardView`, `AgentConfigView`, `App.tsx`, and all Vitest tests (`Trạm Agent`, `Trạm Agent cục bộ`, `agent cục bộ`, `agent nền`). | Replaced all UI, error, aria-label, and test strings across [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx), [AgentStationView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentStationView.tsx), [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx), [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx), [App.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/App.tsx), and 4 Vitest suites. Verified `0` hits across `apps/web/src`, `index.html`, and `vite.config.ts` plus live `🤖 Trạm Agent` Telegram preview with `T-031` `:8000`. | PASS | All 5 Vitest files + `Select-String` scans + `verify_t032.py` |

## Changes / files
All edits strictly scoped within `T-032` allowed paths (`apps/web/**`, `ops/reports/T-032-dev.md`):
- Modified:
  - `apps/web/index.html`
  - `apps/web/vite.config.ts`
  - `apps/web/src/components/AuthGate.tsx`
  - `apps/web/src/components/Sidebar.tsx`
  - `apps/web/src/components/AgentStationView.tsx`
  - `apps/web/src/components/BoardView.tsx`
  - `apps/web/src/components/AgentConfigView.tsx`
  - `apps/web/src/App.tsx`
  - `apps/web/src/__tests__/Dashboard.test.tsx`
  - `apps/web/src/__tests__/LiodAgentAndConfig.test.tsx`
  - `apps/web/src/__tests__/Phase2WatcherMcp.test.tsx`
  - `apps/web/src/__tests__/Phase3AgentStationMonitor.test.tsx`
- Preserved untouched (staged asset):
  - `apps/web/public/corbenic-login-bg.jpg`
- Created:
  - `ops/reports/T-032-dev.md`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `Select-String -Pattern "tác tử\|tác nhân"` across `apps/web/src`, `index.html`, `vite.config.ts` (incl. tests) | Host Windows | 0 | PASS | `ALL-TREE SCAN (incl tests) CLEAN: 0 tác tử/tác nhân` |
| `Select-String -Pattern "tác tử\|tác nhân\|Digital Sanctuary\|Personal Command Hub\|font-mono"` (excl. `__tests__`) | Host Windows | 0 | PASS | `PROD SCAN CLEAN: 0 legacy/mono hits` |
| `npm --prefix apps/web run typecheck` | Host Windows (`tsc`) | 0 | PASS | Zero TypeScript errors |
| `npm --prefix apps/web run lint` | Host Windows (`eslint --max-warnings 0`) | 0 | PASS | 0 errors, 0 warnings |
| `npm --prefix apps/web run test` | Host Windows (`vitest v3.2.7`) | 0 | PASS | `Test Files 5 passed (5)`, `Tests 14 passed (14)` |
| `npm --prefix apps/web run build` | Host Windows (`vite v6.4.6`) | 0 | PASS | Built `dist/` + `manifest.webmanifest` (`precache 12 entries`) |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt & started `corbenix-web` (`5173->80/tcp`) |
| `python ...\scratch\verify_t032.py` (`1440×900` & `390×844`) | Host Windows <-> Docker (`:5173` & `:8000`) | 0 | PASS | Verified `<title>` & `/manifest.webmanifest` (`Corbenix - Personal Work Sanctuary`), `/corbenic-login-bg.jpg` (`1376×768`), desktop right-framed card (`x=857.9`), greeting, `han-labs.github.io ↗` link on `AuthGate` only, Sidebar 5 tabs (`Trạm Agent`), live `🤖 Trạm Agent` test-alert preview, `0` console/page/5xx/overflow errors; visually checked `t032-01`..`t032-04` |

## Limitations / notes
- None observed. Preserved `apps/web/public/corbenic-login-bg.jpg` untouched and executed zero mutations on `agent_configs`, `tasks`, `user_memories`, or `watchdog/config` (`forbidden_writes: []`).
- Full-screen Login screenshots saved for Coordinator inspection:
  - Desktop (`1440×900`): `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t032-01-authgate-desktop.png`
  - Mobile (`390×844`): `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t032-02-authgate-mobile.png`

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for `T-032` review and Wave P3-8 release inspection.
