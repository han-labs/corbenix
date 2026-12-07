# Task report — T-028 — DEV2
- Plan revision / contract version: `1` / `3.3`
- Lease generation / correlation ID: `1` / `assign-t028-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / scope reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase3-digest-rag-selfhost` (working-tree edits strictly scoped under `apps/web/**`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Done Column 1-Click Archive Tick (`BoardView.tsx`) | Every card in `Đã xong` column displays a compact 1-click archive icon button calling `PATCH /api/v1/tasks/{id}` with `{ status: "archived" }`, hiding the card cleanly from `Đã xong` without deleting it. | Added compact `Archive` icon button exclusively when `column.id === "done"` in [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx) (`title="Ẩn khỏi cột Đã xong (giữ vào lưu trữ cho tổng kết & Liod)"`, `aria-label='Lưu trữ khỏi cột Đã xong "{title}"'`). Verified in Vitest and live E2E (`fetched_archived.status === "archived"` while card detaches cleanly from `Đã xong`, `t028-01-done-archived.png`). | PASS | [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx), [LiodAgentAndConfig.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/LiodAgentAndConfig.test.tsx) |
| AC-2 — 7-Day Trash Button & `TrashModal` (`BoardView.tsx`, `TrashModal.tsx`, `DeleteConfirmModal.tsx`) | Compact icon-only `Thùng rác` button in `BoardView` filter bar (numeric badge only when `> 0`); `TrashModal` opens via `GET /api/v1/tasks/trash`, shows 7-day auto-purge notice, and supports `Khôi phục` (`POST /restore`) & `Xóa hẳn` (`DELETE ?permanent=true`). | Added icon-only `34×34 px` `Trash2` button in [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx) (badge hidden when `0`, ochre pill when `> 0`), implemented [TrashModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/TrashModal.tsx) with Contract v3.3 types/hooks, and updated [DeleteConfirmModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/DeleteConfirmModal.tsx) to accurately describe 7-day Trash retention. Verified soft-delete → badge `1` → restore → re-delete → permanent delete in both Vitest and live `verify_t028.py` (`t028-02-trash-modal.png`). | PASS | [TrashModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/TrashModal.tsx), [DeleteConfirmModal.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/DeleteConfirmModal.tsx), [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx) |
| AC-3 — `Củng cố & dọn trí nhớ` Control (`AgentConfigView.tsx`) | Inside `Trợ lý AI → Hành vi & Lịch → Trí nhớ dài hạn của Liod`, add `Củng cố & dọn trí nhớ` calling `POST /api/v1/agent-chat/memories/consolidate` and displaying honest result feedback. | Added `useConsolidateMemoriesMutation` in [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts) (invalidating `agentMemories`, `tasks`, `dashboard`, `trash`) and compact `Củng cố & dọn trí nhớ` button + inline green `summary_message` status alert in [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx). Verified in Vitest and live E2E (`t028-03-memory-consolidate.png`). | PASS | [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts) |
| AC-4 — Quality Gates, Rebuild & Live Chromium E2E | `typecheck`, `lint`, `vitest`, `build` exit `0`; zero `.font-mono`; `corbenix-web` rebuilt on `:5173`; live E2E against `T-027` `:8000` passes (`0` console/page/5xx errors, PO data & `agent_configs` untouched). | Passed `typecheck`, `eslint --max-warnings 0`, Vitest (`4` files, `12 passed`), `vite build`, zero `.font-mono`, `corbenix-web` rebuild, and live Chromium E2E (`verify_t028.py`, `1440×900` & `390×844`, `0` console/page/5xx errors, `forbidden_config_writes: []`, `tasks_end=10`, `trash_end=0`, `memories_end=1`, PO `agent_configs` preserved). | PASS | Commands table below |

## Changes / files
All edits strictly scoped within `T-028` allowed paths (`apps/web/**`, `ops/reports/T-028-dev.md`):
- Modified:
  - `apps/web/src/types/corbenix.ts`
  - `apps/web/src/api/client.ts`
  - `apps/web/src/api/hooks.ts`
  - `apps/web/src/components/BoardView.tsx`
  - `apps/web/src/components/DeleteConfirmModal.tsx`
  - `apps/web/src/components/AgentConfigView.tsx`
  - `apps/web/src/__tests__/LiodAgentAndConfig.test.tsx`
- Created:
  - `apps/web/src/components/TrashModal.tsx`
  - `ops/reports/T-028-dev.md`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows (`tsc`) | 0 | PASS | Zero TypeScript errors |
| `npm --prefix apps/web run lint` | Host Windows (`eslint --max-warnings 0`) | 0 | PASS | 0 errors, 0 warnings |
| `npm --prefix apps/web run test` | Host Windows (`vitest v3.2.7`) | 0 | PASS | `Test Files 4 passed (4)`, `Tests 12 passed (12)` |
| `npm --prefix apps/web run build` | Host Windows (`vite v6.4.6`) | 0 | PASS | Built `dist/` + PWA `sw.js` cleanly |
| `Get-ChildItem ... Select-String -Pattern 'font-mono'` (excluding `__tests__`) | Host Windows | 0 | PASS | Zero matches in production frontend source |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt & started `corbenix-web` on `http://localhost:5173` |
| `python ...\scratch\verify_t028.py` (`1440×900` & `390×844`) | Host Windows <-> Docker (`:5173` & `:8000`) | 0 | PASS | `archived_status: "archived"`, `consolidate_status_text` observed, `forbidden_config_writes: []`, `console_errors: []`, `page_errors: []`, `server_errors: []`; screenshots `t028-01`..`t028-04` visually verified |
| Post-E2E API integrity verification | Host -> `127.0.0.1:8000` | 0 | PASS | `tasks_end=10`, `trash_end=0`, `memories_end=1`, `saved_primary=gemini/gemini-4-hydrogen`, `telegram=True` |

## Limitations / notes
- None observed across automated checks or live E2E workflows. `BoardView` safely guards `Array.isArray(trashQuery.data?.items)` so minimal test mocks or standalone renders without `/tasks/trash` handlers degrade cleanly to `0`.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for `T-028` acceptance review and Contract v3.3 release handoff.
