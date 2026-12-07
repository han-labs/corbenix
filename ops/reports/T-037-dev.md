# Task report — T-037 — DEV2
- Plan revision / contract version: `1` / `4.0` (Phase 4 Wave 1 Frontend: EN/VI Language Switcher, Login Typography Harmony, Cache-Busted Forest-Moss Icons & Multi-Thread Liod UI)
- Lease generation / correlation ID: `1` / `lease-037-1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / scope reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase4-multithread-i18n-benchmarks-readme` (working-tree edits strictly scoped under `apps/web/**`, `ops/reports/T-037-dev.md`, `ops/messages/coordinator/**`; preserved staged `apps/web/public/favicon.ico`, Forest-Moss icons, and `corbenic-login-bg.jpg`; no `git commit` or `git push`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| Part 1 — Cache-Busted Forest-Moss Favicon & Windows Desktop PWA Icons (`index.html`, `vite.config.ts`) | Add `<link rel="icon" href="/favicon.ico?v=2" sizes="any" />`, `?v=2` on `/favicon-32x32.png?v=2` & `/apple-touch-icon.png?v=2` in `index.html`; include `"favicon.ico"` in `includeAssets` and `?v=2` on `/pwa-192x192.png?v=2`, `/pwa-512x512.png?v=2`, `/logo-corbenix-official.jpg?v=2` in `vite.config.ts`. | Updated [index.html](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/index.html) and [vite.config.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/vite.config.ts). Live `GET /` & `GET /manifest.webmanifest` on `:5173` plus asset fetches (`favicon.ico?v=2`, `favicon-32x32.png?v=2`, `pwa-192x192.png?v=2`, `pwa-512x512.png?v=2`) all returned HTTP `200` with `?v=2`. | PASS | [index.html](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/index.html), [vite.config.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/vite.config.ts), `T037MultithreadI18n.test.tsx`, `verify_t037.py` |
| Part 2 — Harmonized Best-Practice Login Typography & Autofill Override (`AuthGate.tsx`, `index.css`) | Keep `Corbenix` in `Newsreader` serif (`text-[22px] font-semibold tracking-tight`); calm `Inter` 2-tone hierarchy (`Personal Work Sanctuary` `text-[12.5px] text-muted-stone`, restrained status pill `border-olive/35 bg-olive-tint/85`, calm greeting `font-sans text-[16px] font-medium`, harmonized label `text-[12.5px] font-medium text-muted-stone`); add `input:-webkit-autofill` parchment inset override (`#faf6ec` / `#242824`) in `index.css`. | Implemented across [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx) and [index.css](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/index.css). Verified compiled stylesheet rule in Chromium (`document.styleSheets` `-webkit-autofill` check) and visually inspected `t037-01-login-vi.png` & `t037-02-login-en.png`. | PASS | [AuthGate.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AuthGate.tsx), [index.css](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/index.css), `t037-01-login-vi.png`, `t037-02-login-en.png` |
| Part 3 — Instant EN / VI Switcher (`LocaleContext.tsx`, `corbenix_locale`, full UI Chrome Coverage) | Zero-dependency `LocaleContext.tsx` (`"vi" \| "en"`, default `"vi"`, persisted in `localStorage` `corbenix_locale`); wrap `App` in `<LocaleProvider>`; place `<LocaleToggle />` at top-right Login viewport & Sidebar footer above `Sign out`; translate UI chrome across AuthGate, Sidebar, BoardView, AgentConfigView, DigestView, AgentStationView, MonitorView, LiodHubPopup, modals/drawers, and date/deadline formatters while keeping user data intact. | Created [LocaleContext.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/i18n/LocaleContext.tsx); wrapped root `<App />` in [App.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/App.tsx); localized all views, modals, badges, drawers, and [format.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/utils/format.ts). Verified `localStorage` persistence across reload, user task text preserved, and live EN/VI switching across Vitest & Chromium E2E (`1440×900` + `390×844`). | PASS | [LocaleContext.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/i18n/LocaleContext.tsx), [Sidebar.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/Sidebar.tsx), [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx), [MonitorView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/MonitorView.tsx), `t037-02..07.png` |
| Part 4 — Liod Multi-Thread Chat UI (`corbenix.ts`, `client.ts`, `hooks.ts`, `LiodHubPopup.tsx`) | Add `ChatThreadSummary` / `ChatThreadDeleteResponse` types, `GET/POST/DELETE /api/v1/agent-chat/threads` client + React Query hooks (`agentChatThreads` invalidation), compact thread selector dropdown with count/preview/delete & shared LTM note (`Trí nhớ dài hạn của Liod vẫn được giữ chung giữa các đoạn chat.` / `Liod's long-term memory is shared across all chats.`), `+ Mới` / `+ New` button, and persisted active thread switching. | Wired Contract v4.0 `/api/v1/agent-chat/threads` in [corbenix.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/types/corbenix.ts), [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts), and [LiodHubPopup.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/LiodHubPopup.tsx). Verified create (`POST` `201`), thread dropdown & shared LTM banner (VI + EN), thread switching, and UI deletion of synthetic thread (`DELETE` cleanup verified against `:8000`). | PASS | [LiodHubPopup.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/LiodHubPopup.tsx), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts), `t037-05-liod-threads-vi.png`, `t037-06-liod-threads-en.png` |

## Changes / files
All edits strictly scoped within `T-037` allowed paths (`apps/web/**`, `ops/reports/T-037-dev.md`):
- Created:
  - `apps/web/src/i18n/LocaleContext.tsx`
  - `apps/web/src/__tests__/T037MultithreadI18n.test.tsx`
  - `ops/reports/T-037-dev.md`
- Modified:
  - `apps/web/index.html`
  - `apps/web/vite.config.ts`
  - `apps/web/src/index.css`
  - `apps/web/src/App.tsx`
  - `apps/web/src/types/corbenix.ts`
  - `apps/web/src/api/client.ts`
  - `apps/web/src/api/hooks.ts`
  - `apps/web/src/utils/format.ts`
  - `apps/web/src/components/AuthGate.tsx`
  - `apps/web/src/components/Sidebar.tsx`
  - `apps/web/src/components/LiodHubPopup.tsx`
  - `apps/web/src/components/BoardView.tsx`
  - `apps/web/src/components/AgentConfigView.tsx`
  - `apps/web/src/components/AgentStationView.tsx`
  - `apps/web/src/components/DigestView.tsx`
  - `apps/web/src/components/MonitorView.tsx`
  - `apps/web/src/components/CardDetailModal.tsx`
  - `apps/web/src/components/RawProvenanceDrawer.tsx`
  - `apps/web/src/components/WatcherStatusBadge.tsx`
  - `apps/web/src/components/AreaBadge.tsx`
  - `apps/web/src/components/DeleteConfirmModal.tsx`
  - `apps/web/src/components/TrashModal.tsx`
  - `apps/web/src/components/RhythmPreviewModal.tsx`
  - `apps/web/src/components/DigestReaderModal.tsx`
  - `apps/web/src/components/VoiceListeningControls.tsx`
- Preserved untouched (staged by Coordinator):
  - `apps/web/public/favicon.ico`, Forest-Moss icons, and `corbenic-login-bg.jpg`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows (`tsc`) | 0 | PASS | Zero TypeScript errors |
| `npm --prefix apps/web run lint` | Host Windows (`eslint --max-warnings 0`) | 0 | PASS | 0 errors, 0 warnings |
| `npm --prefix apps/web test` | Host Windows (`vitest v3.2.7`) | 0 | PASS | `Test Files 6 passed (6)`, `Tests 18 passed (18)` |
| `npm --prefix apps/web run build` | Host Windows (`vite v6.4.6` + PWA v0.21.2) | 0 | PASS | Built `dist/index.html` (`1.41 kB`), `dist/assets/index-v82bzG4L.js` (`568.41 kB`), `dist/assets/index-CGQASLn-.css` (`40.21 kB`), `dist/manifest.webmanifest` (`precache 11 entries`) |
| `Select-String ... -Pattern "font-mono"` (`components/*.tsx`, `i18n/*.tsx`, `App.tsx`) | Host Windows | 0 | PASS | Zero production `.font-mono` occurrences |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt & started `corbenix-web` (`Up (healthy)`, `0.0.0.0:5173->80/tcp`) |
| `python ...\scratch\verify_t037.py` (`1440×900` & `390×844`) | Host Windows <-> Docker (`:5173` & `:8000`) | 0 | PASS | Verified `?v=2` favicons & manifest icons, compiled `-webkit-autofill` parchment CSS, VI/EN toggle + reload persistence (`corbenix_locale`), Sidebar/Board/Monitor EN chrome (all 7 localized surface names/areas/notes + masked `telegram · connected` & scrubbed notes with zero leaked numeric Telegram chat ID), live Liod Multi-Thread create (`chat-59f6c3a3ed`), shared LTM note, thread switch, UI delete + `final_threads == initial_threads` + `final_memories == initial_memories`, `forbidden_writes: []`, zero `.font-mono`/console/page/5xx/overflow errors |

## Limitations / notes
- None observed. Live Liod Multi-Thread E2E created one disposable thread (`chat-59f6c3a3ed`), exercised switching & deletion, and confirmed `initial_threads` and `user_memories` were completely unchanged afterward.
- Follow-up polish applied cleanly to [MonitorView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/MonitorView.tsx): mapped all 7 known `surface.id` entries (`quick_capture`, `voice_stt`, `semantic_search`, `digest_curator`, `daily_rhythm`, `sandbox_agent`, `liod_chat`) and operational note templates cleanly in EN mode, and masked numeric `telegram` chat IDs to `"connected"` (EN) / `"đã kết nối"` (VI) across surface list, detail model field, and operational notes.
- Playwright screenshots saved under artifacts scratch folder:
  - `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t037-01-login-vi.png`
  - `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t037-02-login-en.png`
  - `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t037-03-board-en.png`
  - `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t037-04-monitor-en.png`
  - `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t037-05-liod-threads-vi.png`
  - `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t037-06-liod-threads-en.png`
  - `C:\Users\huynh\.gemini\antigravity\brain\5e8459d6-d4cd-47c1-9118-dd597fd0da62\scratch\t037-07-mobile-en.png`

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for `T-037` QA/acceptance handoff (`feat/phase4-multithread-i18n-benchmarks-readme`).
