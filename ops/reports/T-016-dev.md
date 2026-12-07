# Task report — T-016 — DEV2
- Plan revision / contract version: `1` / `2.0`
- Lease generation / correlation ID: `1` / `assign-t016-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / commit or diff reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase2-watcher-mcp` (scoped `T-016` working-tree changes under `apps/web/**`)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Contract v2.0 Types, REST Client & Hooks | Add Watchdog & MCP types (`WatchdogDeleteResponse`, `WatchdogWsMessage`, `McpToolsDiscoveryResponse`, `McpServersListResponse`, `McpServerPingResponse`, etc.), REST client functions (`buildWatchdogWsUrl`, `deleteWatchdogSession`, `getMcpTools`, `getMcpServers`, `pingMcpServer`), and React Query hooks (`useDeleteWatchdogSessionMutation`, `useMcpToolsQuery`, `useMcpServersQuery`, `usePingMcpServerMutation`). | Added all Contract v2.0 interfaces, REST client helpers, URL/WS builders, and React Query keys/hooks in `corbenix.ts`, `client.ts`, and `hooks.ts`. Verified via `tsc` strict check, mocked unit tests, and live API calls. | PASS | [corbenix.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/types/corbenix.ts#L441-L510), [client.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/client.ts), [hooks.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/api/hooks.ts#L306-L339) |
| AC-2 — Live Auto-Reconnecting Watchdog WebSocket Hook | `useWatchdogWebSocket` connects to `WS /api/v1/watchdog/ws?token=...`, handles `snapshot` / `session_update` / `session_removed` / `pong`, sends `"ping"` every `25s`, retries with `1s -> 2s -> 4s -> 8s -> 15s` backoff, stops reconnect on `4401`, and syncs cleanly with `App.tsx`. | Implemented `useWatchdogWebSocket` in `apps/web/src/hooks/useWatchdogWebSocket.ts` and wired once inside `App.tsx` (passing `watcherSessions`, `watcherConnectionState`, `dismissingSessionKey`, and `onDismissWatcherSession`). Verified fake-timer `25s` keepalive, backoff, `4401` halt, and live `POST /api/v1/watchdog/events` push without page reload. | PASS | [useWatchdogWebSocket.ts](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/hooks/useWatchdogWebSocket.ts), [App.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/App.tsx), [Phase2WatcherMcp.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/Phase2WatcherMcp.test.tsx) |
| AC-3 — Calm `Trạm tác tử cục bộ` (`BoardView`) & `Phiên tác tử cục bộ (Trực tiếp)` (`MonitorView`) | Zero extra clutter on `Bảng việc` when idle; compact collapsible `Trạm tác tử cục bộ` strip above filters when active with plain Vietnamese `WatcherStatusBadge` & `×` dismiss calling `DELETE /api/v1/watchdog/sessions/{session_key}`; collapsible live section above `Lịch sử hoạt động` in `Giám sát`. | Implemented shared `WatcherStatusBadge.tsx` (`Đang chạy`, `Chờ duyệt quyền`, `Hoàn tất`, `Lỗi`, `Nghi treo`), calm conditional `Trạm tác tử cục bộ` strip in `BoardView.tsx`, and collapsible `Phiên tác tử cục bộ (Trực tiếp)` in `MonitorView.tsx` showing live WS connection pill and `Xóa` action. Verified live appearance, UI dismissal, persistence across reload, and mobile `390x844` layout. | PASS | [WatcherStatusBadge.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/WatcherStatusBadge.tsx), [BoardView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/BoardView.tsx), [MonitorView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/MonitorView.tsx) |
| AC-4 — Two-Way MCP Protocol UI (`AgentConfigView`) | Inside `Kết nối & Công cụ` (preserving 4 sub-tabs inside 1 card), lazy-load live `Cổng MCP của Corbenix (Server)` (`/api/v1/mcp`, `2025-03-26`, `Sao chép URL`, 5 tools with `Tự động` / `Cần duyệt HITL` pills) and `Máy chủ MCP bên ngoài (mcp_servers.json)` with safe URL check and interactive `Kiểm tra` ping. | Added `Giao thức MCP (2 chiều)` section inside `AgentConfigView.tsx`'s `integrations` sub-tab (`useMcpToolsQuery` / `useMcpServersQuery` gated on `activeSubTab === "integrations"`, `isSafeHttpUrl` check, clipboard `Sao chép URL`, and live `POST /api/v1/mcp/servers/{id}/ping` showing inline latency, status message, and discovered tool badges). | PASS | [AgentConfigView.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/components/AgentConfigView.tsx), [Phase2WatcherMcp.test.tsx](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/web/src/__tests__/Phase2WatcherMcp.test.tsx) |
| AC-5 — Retro-Parchment Codex Aesthetics, Quality Gates & Live Container Verification | Zero `.font-mono`, natural Vietnamese labels without raw `"Watchdog"` chrome, clean `typecheck`/`lint`/`vitest`/`build`, rebuilt `corbenix-web`, live `1440x900` & `390x844` E2E with 0 console/page/5xx errors, and spotless post-test DB state. | Verified zero `.font-mono` in production source, `typecheck`/`lint`/`vitest` (`6 passed` across 2 files)/`vite build` exit `0`, rebuilt `corbenix-web`, and executed real Chromium E2E against `:5173` + `:8000` (`0` console errors, `0` page errors, `0` HTTP `>=500`, `ws_connections: 2`, screenshots inspected, demo session state reset to `[]`). | PASS | Commands & Browser Verification tables below |

## Changes / files
All edits strictly scoped within `T-016` allowed paths (`apps/web/**`, `ops/reports/T-016-dev.md`):
- Modified:
  - `apps/web/src/types/corbenix.ts` (+71 lines)
  - `apps/web/src/api/client.ts` (+36 lines)
  - `apps/web/src/api/hooks.ts` (+37 lines)
  - `apps/web/src/App.tsx` (+42/-1 lines)
  - `apps/web/src/components/BoardView.tsx` (+95 lines)
  - `apps/web/src/components/MonitorView.tsx` (+144/-3 lines)
  - `apps/web/src/components/AgentConfigView.tsx` (+339 lines)
- Created:
  - `apps/web/src/hooks/useWatchdogWebSocket.ts`
  - `apps/web/src/components/WatcherStatusBadge.tsx`
  - `apps/web/src/__tests__/Phase2WatcherMcp.test.tsx`
  - `ops/reports/T-016-dev.md`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `npm --prefix apps/web run typecheck` | Host Windows (`tsc`) | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` |
| `npm --prefix apps/web run lint` | Host Windows (`eslint --max-warnings 0`) | 0 | PASS | 0 warnings, 0 errors |
| `npm --prefix apps/web run test` | Host Windows (`vitest v3.2.7`) | 0 | PASS | `Test Files 2 passed (2)`, `Tests 6 passed (6)` (`Phase2WatcherMcp.test.tsx` 3/3 + `Dashboard.test.tsx` 3/3) |
| `npm --prefix apps/web run build` | Host Windows (`vite v6.4.6`) | 0 | PASS | Built `dist/` + `sw.js` cleanly |
| `Get-ChildItem ... Select-String 'font-mono'` (excluding `__tests__`) | Host Windows | 0 | PASS | `ZERO_PRODUCTION_FONT_MONO_OK` |
| `docker compose up -d --no-deps --build web` | Host -> Docker Desktop | 0 | PASS | Rebuilt `corbenix-web` and started healthy on `http://localhost:5173` |
| `python ...\scratch\verify_t016.py` (real Playwright Chromium E2E against `:5173` + `:8000`) | Host Windows <-> Docker (`1440x900` & `390x844`) | 0 | PASS | `{"ok": true, "ws_connections": 2, "console_errors": 0, "page_errors": 0, "server_errors": 0}`; visually inspected `01-board-idle.png`, `02-board-live-watcher.png`, `03-monitor-live-watcher.png`, `04-agent-config-mcp.png`, `05-mobile-board.png` |
| `GET /api/v1/watchdog/sessions` post-cleanup check | Live Docker `:8000` | 0 | PASS | `{"mode":"phase2_standby","sessions":[]}` |

## Limitations / notes
- Cross-task observation from live `GET /api/v1/mcp/tools`: the backend-provided description string on tool `report_agent_progress` currently reads `"Report local coding agent status/progress into Corbenix Watchdog hook."` (`apps/api/app/modules/mcp/`, outside `T-016` scope). All Corbenix web UI headings, badges, and controls contain zero raw `"Watchdog"` terminology.
- `Local Docs & Code Reader (Example)` in mounted `/app/mcp_servers.json` has `enabled: false` by default, so clicking `Kiểm tra` verified live `POST /api/v1/mcp/servers/local-docs-mcp/ping` returning `{"ok":false,"latency_ms":0,"message":"Máy chủ MCP 'Local Docs & Code Reader (Example)' đang tắt (enabled=false)."}`; rendering of discovered external read/write tools on `ok: true` ping responses is verified via `Phase2WatcherMcp.test.tsx`.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) for `T-016` / Wave P2-W2 whole-branch QA handoff.
