# Task report — T-020 — DEV2
- Plan revision / contract version: `1` / `3.0`
- Lease generation / correlation ID: `1` / `assign-t020-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / commit or diff reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase3-digest-rag-selfhost` (scoped `T-020` working-tree changes under `apps/web/**`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Contract v3.0 Digest & RAG Types, API Client & Hooks | Add `citation_grounded` on `DigestItem`, `DigestSource*` + `DigestRefreshResponse` + `DocumentUploadResponse` + `ContextAsk*` schemas, `FormData` upload support without manual `Content-Type`, and React Query hooks/invalidations. | Implemented all Contract v3.0 types in `corbenix.ts`, multipart `FormData` handling + 7 API methods in `client.ts`, and 7 React Query queries/mutations in `hooks.ts`. Verified via `tsc`, Vitest, and live HTTP flows. | PASS | [corbenix.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/types/corbenix.ts), [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts) |
| AC-2 — Live AI Digest Sources CRUD, On-Demand Refresh & Reader Badge | Replace legacy localStorage sources in `DigestView.tsx` with DB-backed `GET/POST/PATCH/DELETE /api/v1/digest/sources`, add `Cập nhật tin AI` (`POST /api/v1/digest/refresh`) with summary banner, keep feed cards decluttered, and show `Đã kiểm chứng nguồn` pill inside `DigestReaderModal.tsx`. | Removed `localStorage` digest source prefs; wired live 6 seeded AI feeds with add/enable-toggle/delete persistence across reload, `Cập nhật tin AI` refresh summary banner (`Đã kiểm tra 6 nguồn · Đăng 25 bài mới...`), decluttered cards, and subtle olive `Đã kiểm chứng nguồn` badge in `DigestReaderModal.tsx`. | PASS | [DigestView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/DigestView.tsx), [DigestReaderModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/DigestReaderModal.tsx), [Phase3DigestRag.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/Phase3DigestRag.test.tsx) |
| AC-3 — `CardDetailModal` PDF/MD/TXT Upload & Cited `Hỏi tài liệu (RAG)` UI | Keep compact `Xóa`/`Đóng`/`Lưu` inline footer; add `Tải file (PDF/MD)` (`POST /api/v1/context-items/upload-document` scoped to `task_id` & `life_area`) + inline chunk feedback; add `Hỏi tài liệu (RAG)` panel (`POST /api/v1/context-items/ask`) displaying answer, token budget, and citations (`Từ khóa` / `Ngữ nghĩa`). | Implemented client `.pdf`/`.md`/`.txt` + `<= 10 MB` pre-checks, multipart upload updating `Tài liệu liên quan` immediately, and compact `Hỏi tài liệu (RAG)` Q&A panel displaying grounded answer, token budget (`used_tokens / budget_tokens`), and numbered citations with `Từ khóa`/`Ngữ nghĩa` pills while preserving the inline footer row. | PASS | [CardDetailModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/CardDetailModal.tsx), [Phase3DigestRag.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/Phase3DigestRag.test.tsx) |
| AC-4 — Quality Gates, Zero `.font-mono`, & Web Container Build | `typecheck`, `lint`, `vitest`, `vite build` exit `0`; zero `.font-mono` in production source; `corbenix-web` rebuilt & healthy on `:5173`. | Passed `typecheck`, `eslint --max-warnings 0`, Vitest (`3` files, `8 passed`), `vite build`, `ZERO_PRODUCTION_FONT_MONO_OK`, and rebuilt `corbenix-web` cleanly on `:5173`. | PASS | Commands table below |
| AC-5 — Live Browser E2E (`1440x900` & `390x844`) & Clean Seeded Demo Reset | Live Playwright E2E against `:5173` + `:8000` (`0` console/page/5xx errors), visually inspect screenshots, and run `python scripts/seed_demo.py --reset` preserving the 6 AI sources. | Executed full Chromium E2E across `1440x900` & `390x844` (`0` console/page/HTTP>=500 errors, screenshots `t020-01`..`t020-04` visually inspected), reset demo DB (`7` tasks, `1` pending approval, `4` digest items), and verified `GET /api/v1/digest/sources` retains all `6` AI sources (`['Hugging Face Blog', "Simon Willison's AI Weblog", "Lil'Log (AI Research)", 'LangChain Engineering', 'Google AI & DeepMind', 'OpenAI News']`). | PASS | Commands & verification table below |

## Changes / files
All edits strictly scoped within `T-020` allowed paths (`apps/web/**`, `ops/reports/T-020-dev.md`):
- Modified:
  - `apps/web/src/types/corbenix.ts`
  - `apps/web/src/api/client.ts`
  - `apps/web/src/api/hooks.ts`
  - `apps/web/src/components/DigestView.tsx`
  - `apps/web/src/components/DigestReaderModal.tsx`
  - `apps/web/src/components/CardDetailModal.tsx`
- Created:
  - `apps/web/src/__tests__/Phase3DigestRag.test.tsx`
  - `ops/reports/T-020-dev.md`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows (`tsc`) | 0 | PASS | Zero TypeScript errors |
| `npm --prefix apps/web run lint` | Host Windows (`eslint --max-warnings 0`) | 0 | PASS | 0 warnings, 0 errors |
| `npm --prefix apps/web run test` | Host Windows (`vitest v3.2.7`) | 0 | PASS | `Test Files 3 passed (3)`, `Tests 8 passed (8)` (`Phase3DigestRag.test.tsx` 2/2, `Phase2WatcherMcp.test.tsx` 3/3, `Dashboard.test.tsx` 3/3) |
| `npm --prefix apps/web run build` | Host Windows (`vite v6.4.6`) | 0 | PASS | Built `dist/` + PWA `sw.js` cleanly |
| `Get-ChildItem ... Select-String 'font-mono'` (excluding `__tests__`) | Host Windows | 0 | PASS | `ZERO_PRODUCTION_FONT_MONO_OK` |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt `corbenix-web` and started healthy on `http://localhost:5173` |
| `python ...\scratch\verify_t020.py` (live Chromium E2E against `:5173` + `:8000`) | Host Windows <-> Docker (`1440x900` & `390x844`) | 0 | PASS | `{"ok": true, "console_errors": 0, "page_errors": 0, "server_errors": 0}`; screenshots `t020-01-digest-reader.png`, `t020-02-digest-sources-refresh.png`, `t020-03-card-rag-qa.png`, `t020-04-mobile-digest.png` visually verified |
| `python scripts/seed_demo.py --reset` + post-reset verification | Host -> Docker `:8000` | 0 | PASS | Demo data reset cleanly (`7` tasks, `1` approval, `4` digest items); `DIGEST_SOURCES: 6`, `WATCHDOG: {'mode': 'phase2_standby', 'sessions': []}` |

## Limitations / notes
- Automated UI upload flow in `verify_t020.py` tested a multi-section `.md` document end-to-end against live `POST /api/v1/context-items/upload-document` (`201`) and `POST /api/v1/context-items/ask` (`200`); binary `.pdf` extraction (`pypdf`), `.txt` parsing, and client `.exe` rejection are verified across `test_document_rag.py` (`T-019`) and `Phase3DigestRag.test.tsx`.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) to coordinate integrated Wave P3-2 / whole-branch QA review (`T-020` + `T-021`).
