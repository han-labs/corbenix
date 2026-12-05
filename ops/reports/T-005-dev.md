# Task report — T-005 — DEV2
- Plan revision / contract version: `2` / `1.0`
- Lease generation / worker ID: `1` / `5e8459d6-d4cd-47c1-9118-dd597fd0da62`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / commit or diff reference: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` | base `9d9cb6d` (exclusive `apps/web/**` scope only; zero overlap with `T-002` in `apps/api/**`)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T005-01 (`REQ-015`, `REQ-019`) | Illuminated Ledger light palette (`#F6F1E7`, `#FFFDF8`, `#EFE8D8`, `#D8D1C5`, `#23232A`, `#45454E`, `#9B2C2C`/`#9A6700`/`#22664D` + Lucide icons), `Newsreader` + `Inter` + `JetBrains Mono`, official Corbenix logo, zero emoji icons, `Corbenix · by Huynh Gia Han` footer | Verified Tailwind tokens, Google Fonts (`index.html`), `/logo-corbenix-official.jpg` on AuthGate & `/corbenix-castle-mark.png` in top header, Lucide SVG icons only (regex test confirms zero emojis), WCAG contrast ratios computed >= 4.63:1 across all semantic pairs, and `Corbenix · by Huynh Gia Han` footer on every screen | PASS | `apps/web/tailwind.config.ts`, `apps/web/index.html`, `Dashboard.test.tsx`, `final_step_12.png` |
| AC-T005-02 (`REQ-015`) | Contract v1.0 typed client + TanStack Query hooks + 4-zone Dashboard (Watchdog standby, Tier-1 max 3 + overflow + 2–5m `first_step` + expandable Context Pack, Overload & Stale alerts, Tier-2 4 fixed Vietnamese life areas, CRUD modals, Quick Capture, `inbox_raw` drawer with authenticated Blob image + revoke on unmount, HITL approve/reject) + Telemetry tab | Implemented `src/types/corbenix.ts`, `src/api/{client,hooks}.ts`, and modular components (`WatchdogZone`, `Tier1DeskZone`, `AlertsRhythmZone`, `Tier2LedgerZone`, `TaskActionButtons`, `TaskModal`, `DeleteConfirmModal`, `RawProvenanceDrawer`, `RhythmPreviewModal`, `TelemetryView`). All flows verified in Vitest (`3 passed`) against Contract v1.0 payloads, including `URL.revokeObjectURL` cleanup on drawer close | PASS | `apps/web/src/api/*`, `apps/web/src/components/*`, `Dashboard.test.tsx` (`3 passed`), `npm run typecheck`, `npm run build` |
| AC-T005-03 | AuthGate & form validation errors (`role="alert"`), loading skeletons, empty states, keyboard focus rings, `aria-label`, `cursor-pointer`, `prefers-reduced-motion`, plus `ADV-T001-01` Workbox denylist | Verified empty-token & 401/404 `role="alert"` banners, password visibility toggle, Escape-to-close on modals/drawers, `prefers-reduced-motion` CSS rule, and `denylist:[/^\/api/,/^\/manifest\.webmanifest$/]` in `dist/sw.js` | PASS | `AuthGate.tsx`, `index.css`, `vite.config.ts`, `dist/sw.js`, `Dashboard.test.tsx`, live browser verification |
| AC-T005-04 | Real browser verification at `1440px` desktop & `375px` iPhone viewports (zero horizontal overflow, zero console errors) + `lint`, `typecheck`, `test`, `build` | `typecheck`, `lint`, `test` (`3/3`), `build` all exit `0`; `corbenix-web` rebuilt (`--no-deps web`); live browser verified `1440x900` & `375x812` with `0` console errors and zero horizontal overflow (`375px` `html`/`body` width `375`) | PASS | `task-404` command outputs, browser subagent `ba311f67-6559-4d92-9964-24bb70e89e97`, `final_step_12.png` |

## Changes / files
- **Modified (strictly within `T-005` Allowed paths):**
  - `apps/web/vite.config.ts` (added `workbox.navigateFallbackDenylist: [/^\/api/, /^\/manifest\.webmanifest$/]` + `cleanupOutdatedCaches: true` per `ADV-T001-01`)
  - `apps/web/src/index.css` (`tabular-nums` helper + base styling + `prefers-reduced-motion`)
  - `apps/web/src/App.tsx` (AuthGate / 4-zone Dashboard / Telemetry orchestration, modals, footer)
- **Added (`apps/web/src/**`):**
  - `apps/web/src/types/corbenix.ts`
  - `apps/web/src/utils/format.ts`
  - `apps/web/src/api/client.ts`
  - `apps/web/src/api/hooks.ts`
  - `apps/web/src/components/{AuthGate,WatchdogZone,AlertsRhythmZone,Tier1DeskZone,Tier2LedgerZone,TaskActionButtons,TaskModal,DeleteConfirmModal,RawProvenanceDrawer,RhythmPreviewModal,TelemetryView}.tsx`
  - `apps/web/src/__tests__/Dashboard.test.tsx`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows Node v22.18.0 | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` (`task-404`) |
| `npm --prefix apps/web run lint` | Host Windows Node v22.18.0 | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` (`task-404`) |
| `npm --prefix apps/web run test` | Host Windows Node v22.18.0 | 0 | PASS | `vitest run --passWithNoTests`: `1 passed`, `3 passed (3)` (`task-404`) |
| `npm --prefix apps/web run build` | Host Windows Node v22.18.0 | 0 | PASS | `dist/manifest.webmanifest` (`0.51 kB`), `dist/sw.js` with `denylist` (`task-404`) |
| `docker compose up -d --no-deps --build web` | Host Windows + Docker | 0 | PASS | `corbenix-web` rebuilt cleanly without touching `api`/`postgres` (`task-404`) |

## Findings (BUG-ID, severity, repro, expected/actual)
None unresolved. (Fixed one Vitest test selector ambiguity during self-test where Zone 3 alerts and the modal validation alert both used `role="alert"`, scoped assertion to `within(taskDialog)`.)

## Limitations / risk / unresolved items
- **Wave 1 backend dependency boundary:** Live `GET http://localhost:8000/api/v1/dashboard` returns `404 Not Found` in Wave 1 because Wave 2 REST routers (`T-003` & `T-004`) are not implemented yet. Live browser test verified AuthGate -> `/api/v1/health` (200) -> `/api/v1/dashboard` (404) error-alert handling and responsive layout, while full 4-zone CRUD/HITL/Telemetry DOM journeys were tested in Vitest with Contract v1.0 mock responses. Full live API-to-UI E2E Journeys #1–#6 remain scheduled for `T-007` and `G5-WBR`.
- **Parallel tree note:** `apps/api/**`, `docs/**`, and `ops/tasks/**` changes present in `git status` belong to Coordinator and DEV1 (`T-002`) and were left untouched by DEV2.

## Remaining work / next owner
- Independent G4 QA review of `T-005` by standalone **Reviewer** (`bf30525b-f8fe-4b1b-a152-33bddb5ef743`).
- After `T-002` & `T-005` pass QA, Wave 2 (`T-004` DEV1 || `T-003` DEV2) wires the live REST endpoints into `core_routers.py` and `agent_routers.py`.

## Browser verification (if affected UI)
- **Host-verified `BROWSER_HOST_FACTS` (`ba311f67-6559-4d92-9964-24bb70e89e97`):**
  - `visited_origins: http://localhost:5173`
  - `blocked_origins: none`
  - `latest_screenshot: C:/Users/huynh/.gemini/antigravity/brain/5e8459d6-d4cd-47c1-9118-dd597fd0da62/browser_evidence/ba311f67-6559-4d92-9964-24bb70e89e97/final_step_12.png`
- **Observed actions & results:**
  - `1440x900` desktop: Initial reload updated Workbox SW to T-005 build (`index-DcZ56qcY.js`, `index-C_O9kvdU.css`, HTTP 200); live `GET http://localhost:8000/api/v1/health` returned HTTP 200 (`Online (v1.0, pgvector ready)`); logo `/logo-corbenix-official.jpg` rendered (`64x64`); empty submit triggered `role="alert"` (`"Please enter your local CORBENIX_API_TOKEN to unlock the ledger."`); show/hide token toggle worked; submitting token triggered `OPTIONS` (200) + `GET http://localhost:8000/api/v1/dashboard` (404) and rendered `role="alert"` (`"API error (404): Not Found"`) cleanly; `0` uncaught console errors.
  - `375x812` mobile: `html` and `body` measured `375x812`, `main` & `footer` `343px` (`x=16`), zero horizontal overflow.
  - Reload & manifest check: Reloaded `http://localhost:5173/` (`200 OK`, `0` console errors); `/manifest.webmanifest` HTTP `200`.
  - Visual confirmation: Inspected `final_step_12.png` via `read_file`.
