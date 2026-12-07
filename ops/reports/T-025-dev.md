# Task report — T-025 — DEV2
- Plan revision / contract version: `1` / `3.2`
- Lease generation / correlation ID: `1` / `assign-t025-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / scope reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase3-digest-rag-selfhost` (working-tree edits strictly scoped under `apps/web/**`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Smooth Chat Flow, Thinking Pulse, Progressive Reveal, Justified Formatting & Smart `↓` Jump | Sending immediately shows optimistic user bubble + animated thinking pulse; reply reveals progressively with justified Markdown formatting (zero `dangerouslySetInnerHTML`), keeps reading scroll intact without yanking to bottom, and displays tiny floating circular `↓` only when not near bottom. | Implemented optimistic user bubble + pulsing `Shield` / 3 bouncing dots bubble (`"Liod đang suy nghĩ và kiểm tra Corbenix..."`), word-chunked reveal on newly arrived replies, pure React [MarkdownLite.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/MarkdownLite.tsx) (`text-justify leading-relaxed`, bold, italic, bullet/numbered lists, zero `.font-mono`), smart scroll threshold `< 48px`, and floating `↓` button (`w-8 h-8 rounded-full`). Verified in Vitest and live E2E (`align="justify"`, `scrollHeight=1147`, `clientHeight=411`, screenshot `t025-02-chat-jump-button.png`). | PASS | [LiodHubPopup.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/LiodHubPopup.tsx), [MarkdownLite.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/MarkdownLite.tsx), [LiodAgentAndConfig.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/LiodAgentAndConfig.test.tsx) |
| AC-2 — Popup Header Resize (`Small` `440×600` ↔ `Medium` `640×720`) | Header toggle button switches smoothly between Small (`440×600`) and Medium (`640×720`) while preserving 3 tabs (`Chat Liod`, `Nhập nhanh`, `Chờ duyệt`). | Added header `Mở rộng (Vừa)` / `Thu gọn (Nhỏ)` button toggling `w-[440px] h-[600px]` ↔ `w-[640px] h-[720px]` cleanly across Vitest and live Chromium E2E (`t025-01-medium-popup.png`). | PASS | [LiodHubPopup.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/LiodHubPopup.tsx) |
| AC-3 — Inline HITL `Duyệt` / `Từ chối` Inside Chat Bubbles | Render inline `Duyệt` / `Từ chối` buttons on Liod bubbles when HITL proposals exist; resolving syncs board & approvals cleanly. | Added `ChatInlineApproval` + `pending_approvals` Contract v3.2 support in [corbenix.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/types/corbenix.ts) and [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts); resolved inline cards persist settled status (`Đã duyệt` / `Đã từ chối`) via `resolvedInlineSnapshots` even after `/history` removes settled items from `pending_approvals`. Verified live (`t025-03-inline-hitl.png`) and in Vitest. | PASS | [LiodHubPopup.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/LiodHubPopup.tsx), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts), [LiodAgentAndConfig.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/LiodAgentAndConfig.test.tsx) |
| AC-4 — `Trí nhớ dài hạn của Liod` Manager & `gemini-embedding-001` Preset Chip | Inside `Trợ lý AI → Hành vi & Lịch`, add collapsible `Trí nhớ dài hạn của Liod` with live `GET/POST/DELETE /api/v1/agent-chat/memories`; add clickable `gemini-embedding-001` preset chip under `Mô hình Embedding`. | Implemented `getAgentMemories` / `createAgentMemory` (auto-generating valid unique `memory_key` matching backend Pydantic `UserMemoryUpsertRequest`) / `deleteAgentMemory` in [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts) + hooks, collapsible `Trí nhớ dài hạn của Liod` accordion in `Hành vi & Lịch` using `role="group"` (no nested `<form>`), and clickable `gemini-embedding-001` / `stub-hash-768` chips under `Mô hình Embedding`. | PASS | [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx), [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts) |
| AC-5 — Static Checks, Unit Tests, Zero `.font-mono` & Web Container Rebuild | `typecheck`, `lint`, `vitest`, `build` exit `0`; zero `.font-mono` in production UI; `corbenix-web` rebuilt & healthy on `:5173`. | Passed `typecheck`, `eslint --max-warnings 0`, Vitest (`4` files, `10 passed`), `vite build`, zero `.font-mono`, and `corbenix-web` rebuilt cleanly on `:5173`. | PASS | Commands table below |
| AC-6 — Live Chromium E2E (`1440×900` & `390×844`) & PO Data Preservation | Live E2E against `:5173` + `:8000` (`T-024`) passes (`0` console/page/5xx errors); preserve PO's `agent_configs` & pre-existing data and clean up smoke items. | Passed `verify_t025.py` on isolated `thread_id=e2e-t025` (`forbidden_config_writes: []`, `console_errors: []`, `page_errors: []`, `server_errors: []`) across desktop & `390×844` mobile; restored `tasks_end=11`, `memories_end=0`, `e2e_chat_end=0`, `default_chat_end=4`, and preserved PO's `agent_configs` (`gemini/gemini-4-hydrogen`, `telegram=True`). | PASS | Screenshots `t025-01`..`t025-05` visually verified |

## Changes / files
All edits strictly scoped within `T-025` allowed paths (`apps/web/**`, `ops/reports/T-025-dev.md`):
- Modified:
  - `apps/web/src/types/corbenix.ts`
  - `apps/web/src/api/client.ts`
  - `apps/web/src/api/hooks.ts`
  - `apps/web/src/components/LiodHubPopup.tsx`
  - `apps/web/src/components/AgentConfigView.tsx`
  - `apps/web/src/__tests__/LiodAgentAndConfig.test.tsx`
- Created:
  - `apps/web/src/components/MarkdownLite.tsx`
  - `ops/reports/T-025-dev.md`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows (`tsc`) | 0 | PASS | Zero TypeScript errors |
| `npm --prefix apps/web run lint` | Host Windows (`eslint --max-warnings 0`) | 0 | PASS | 0 errors, 0 warnings |
| `npm --prefix apps/web run test` | Host Windows (`vitest v3.2.7`) | 0 | PASS | `Test Files 4 passed (4)`, `Tests 10 passed (10)` |
| `npm --prefix apps/web run build` | Host Windows (`vite v6.4.6`) | 0 | PASS | Built `dist/` + PWA `sw.js` cleanly |
| `Get-ChildItem ... Select-String -Pattern 'font-mono'` (excluding `__tests__`) | Host Windows | 0 | PASS | Zero matches in production frontend source |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt & started `corbenix-web` on `http://localhost:5173` |
| `python ...\scratch\verify_t025.py` (`1440×900` & `390×844`) | Host Windows <-> Docker (`:5173` & `:8000`) | 0 | PASS | `align: "justify"`, `scrollHeight: 1147`, `clientHeight: 411`, `forbidden_config_writes: []`, `console_errors: []`, `page_errors: []`, `server_errors: []`; visually inspected `t025-01`..`t025-05` |
| Post-E2E API integrity verification | Host -> `127.0.0.1:8000` | 0 | PASS | `tasks_end=11`, `memories_end=0`, `default_chat_end=4`, `e2e_chat_end=0`, `saved_primary=gemini/gemini-4-hydrogen`, `telegram=True` |

## Integration findings resolved during live E2E
1. **`POST /api/v1/agent-chat/memories` required `memory_key` (`422`):** `UserMemoryUpsertRequest` in `T-024` requires non-empty `memory_key`; added client-side ASCII-normalized `memory_key` derivation (`${category}:${slug}_${ts}`) in [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts) whenever caller omits `memory_key`.
2. **Inline approval card persistence after `/history` refetch:** Because `T-024`'s `GET /agent-chat/history` populates `pending_approvals` only while `status == "pending"`, resolving an inline proposal cleared its card on refetch and left a stale `Xem mục Chờ duyệt` button. Fixed in [LiodHubPopup.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/LiodHubPopup.tsx) using `resolvedInlineSnapshots` and `activeApprovalMap` gating.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for `T-025` acceptance review and integrated Contract v3.2 verification (`T-024` + `T-025`).
