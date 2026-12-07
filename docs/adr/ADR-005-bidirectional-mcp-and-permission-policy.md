# ADR-005: Bidirectional MCP Architecture with Default-Deny `PermissionPolicy` and Non-Blocking Watchdog

- **Status:** Accepted
- **Date:** 2026-12-06
- **Owner:** Corbenix Architecture (`T-021`)

## Context

Corbenix coordinates multiple local coding agents (Antigravity, Codex, Claude Code) alongside external developer tools. Agents should be able to query Tier 1 focus tasks, search project memory, and propose updates back to Corbenix — while Corbenix may invoke external MCP tool servers (`mcp_servers.json`). Simultaneously, the local Watchdog CLI/hook bridge (`apps/watcher/`) must report agent status without leaking credentials or blocking the developer's active coding session when Corbenix is offline.

## Decision

1. **Corbenix Inbound MCP Server (`apps/api/app/modules/mcp/server.py`, `stdio_bridge.py`):**
   - Implements MCP JSON-RPC (`MCP_PROTOCOL_VERSION = "2025-03-26"`) over both FastAPI Streamable HTTP (`/mcp`) and local stdio (`stdio_bridge.py`).
   - Exposes read-only tools (`list_tier1_tasks`, `search_context`, `get_task_detail`) with `permission="auto"`, routes agent heartbeats safely via `report_agent_progress` callbacks (preserving `INV-5`), and requires `propose_task_update` to create a HITL `PendingApproval` (`permission="ask"`) rather than mutating database rows directly.
2. **External MCP Client Registry & Default-Deny Policy (`client_registry.py`, `policy.py`, `mcp_servers.json`):**
   - Loads external server configurations from `CORBENIX_MCP_SERVERS_PATH` (defaulting to `/app/mcp_servers.json`), validating URL schemes (`http`/`https`) and resolving credentials dynamically from `headers_env` environment variables without persisting or logging plaintext secrets.
   - `PermissionPolicy` enforces **default-deny**: only explicitly allowlisted `read_tools` resolve to `read / auto`; `write_tools` AND any unknown/unlisted tools default to `write / ask` and raise `ApprovalRequiredError` unless authorized by a resolved `approved_approval_id`. (If a tool appears in both lists, `write` takes precedence.)
3. **Non-Blocking Watchdog Telemetry (`apps/watcher/`, `apps/api/app/modules/watchdog/`):**
   - `daemon.py` and `hook_bridge.py` post session updates authenticated by `CORBENIX_API_TOKEN` over HTTP/WebSocket (rejecting invalid WS tokens with close code `4401`) and fail open locally with logs if the backend is unavailable.
   - Backend notification routing (`should_notify`) suppresses noisy `running` heartbeats, deduplicates identical terminal `done` / `waiting_approval` states, and applies cooldowns to repeated `error` / `stalled` alerts.

## Consequences

### Positive
- **Zero Silent External Tool Mutations:** Unlisted or write-capable external MCP tools cannot execute without explicit human approval (`test_mcp_policy.py`).
- **Secret Hygiene:** Config templates commit only env var names (`headers_env`), never credential values, and JSON log formatting strips `Bearer` / secret keys.
- **Resilient Local Developer UX:** Stopping the Corbenix Docker stack never freezes IDE hooks or local agent terminals.

### Trade-offs
- Administrators configuring a new external MCP server in `mcp_servers.json` must explicitly list safe read-only tool names under `read_tools`; any omitted tool prompts for HITL approval.
- Inbound MCP write actions remain proposal-based until approved in the Web UI or Telegram bot.
