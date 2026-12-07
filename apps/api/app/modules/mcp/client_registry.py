"""External MCP Client Registry with secret-safe header injection and default-deny PermissionPolicy."""

import json
import os
from pathlib import Path
import time
from typing import Any
import uuid

import httpx

from app.modules.mcp.policy import PermissionPolicy
from app.modules.mcp.schemas import (
    McpDiscoveredToolSchema,
    McpServerConfigEntry,
    McpServerPingResponse,
    McpServerSummarySchema,
)

ENV_MCP_SERVERS_PATH = "CORBENIX_MCP_SERVERS_PATH"


def _redact_secrets(text: str, secrets: list[str]) -> str:
    masked = text
    for secret in secrets:
        if secret:
            masked = masked.replace(secret, "***")
    return masked


def _parse_jsonrpc_body(resp: httpx.Response) -> dict[str, Any]:
    """Parse standard JSON or Streamable-HTTP `text/event-stream` JSON-RPC payload."""
    content_type = resp.headers.get("content-type", "").lower()
    if "text/event-stream" in content_type:
        for line in resp.text.splitlines():
            stripped = line.strip()
            if stripped.startswith("data:"):
                raw_json = stripped.removeprefix("data:").strip()
                if raw_json and raw_json != "[DONE]":
                    parsed = json.loads(raw_json)
                    if isinstance(parsed, dict):
                        return parsed
        return {}
    parsed = resp.json()
    return parsed if isinstance(parsed, dict) else {}


class McpClientRegistry:
    """Loads external Streamable-HTTP MCP servers from JSON and gates tool calls via `PermissionPolicy`."""

    def __init__(
        self,
        *,
        config_path: str | Path | None = None,
        policy: PermissionPolicy | None = None,
    ) -> None:
        self._explicit_path = Path(config_path) if config_path is not None else None
        self.policy = policy or PermissionPolicy()

    def resolve_config_path(self) -> Path:
        if self._explicit_path is not None:
            return self._explicit_path
        env_override = os.environ.get(ENV_MCP_SERVERS_PATH, "").strip()
        if env_override:
            return Path(env_override)
        candidates = [
            Path.cwd() / "mcp_servers.json",
            Path(__file__).resolve().parents[3] / "mcp_servers.json",
        ]
        for candidate in candidates:
            if candidate.exists():
                return candidate
        return Path(__file__).resolve().with_name("default_mcp_servers.json")

    def load_servers(self) -> list[McpServerConfigEntry]:
        path = self.resolve_config_path()
        if not path.exists():
            return []
        raw_text = path.read_text(encoding="utf-8")
        if not raw_text.strip():
            return []
        payload = json.loads(raw_text)
        raw_list = payload.get("servers", []) if isinstance(payload, dict) else []
        if not isinstance(raw_list, list):
            raise ValueError("mcp_servers.json 'servers' field must be a JSON array.")
        return [McpServerConfigEntry.model_validate(item) for item in raw_list]

    def get_server(self, server_id: str) -> McpServerConfigEntry | None:
        for entry in self.load_servers():
            if entry.id == server_id:
                return entry
        return None

    def list_servers(self) -> tuple[str, list[McpServerSummarySchema]]:
        resolved = str(self.resolve_config_path())
        summaries = [
            McpServerSummarySchema(
                id=entry.id,
                name=entry.name,
                transport=entry.transport,
                url=entry.url,
                enabled=entry.enabled,
                default_permission=entry.default_permission,
                read_tools=list(entry.read_tools),
                write_tools=list(entry.write_tools),
                status="configured" if entry.enabled else "disabled",
            )
            for entry in self.load_servers()
        ]
        return resolved, summaries

    @staticmethod
    def _build_outbound_headers(entry: McpServerConfigEntry) -> tuple[dict[str, str], list[str]]:
        headers: dict[str, str] = {
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        }
        secrets: list[str] = []
        for header_name, env_var in entry.headers_env.items():
            env_val = os.environ.get(env_var.strip(), "").strip()
            if env_val:
                headers[header_name] = env_val
                secrets.append(env_val)
                if env_val.lower().startswith("bearer "):
                    bare = env_val[7:].strip()
                    if bare:
                        secrets.append(bare)
        secrets.sort(key=len, reverse=True)
        return headers, secrets

    async def ping_server(
        self,
        server_id: str,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> McpServerPingResponse | None:
        """Probe server with `initialize` + `tools/list`; returns None if `server_id` unknown."""
        entry = self.get_server(server_id)
        if entry is None:
            return None

        if not entry.enabled:
            return McpServerPingResponse(
                ok=False,
                server_id=entry.id,
                latency_ms=0,
                tools=[],
                message=f"Máy chủ MCP '{entry.name}' đang tắt (enabled=false).",
            )

        headers, secrets = self._build_outbound_headers(entry)
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=6.0, transport=transport) as client:
                init_resp = await client.post(
                    entry.url,
                    headers=headers,
                    json={
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "initialize",
                        "params": {
                            "protocolVersion": "2025-03-26",
                            "capabilities": {},
                            "clientInfo": {"name": "corbenix-mcp-client", "version": "2.0"},
                        },
                    },
                )
                init_resp.raise_for_status()
                init_body = _parse_jsonrpc_body(init_resp)
                if "error" in init_body:
                    err_msg = _redact_secrets(
                        str((init_body.get("error") or {}).get("message") or "Initialize error"),
                        secrets,
                    )
                    latency = int((time.perf_counter() - started) * 1000)
                    return McpServerPingResponse(
                        ok=False,
                        server_id=entry.id,
                        latency_ms=latency,
                        tools=[],
                        message=f"Initialize thất bại: {err_msg}",
                    )

                session_id = init_resp.headers.get("mcp-session-id")
                call_headers = dict(headers)
                if session_id:
                    call_headers["Mcp-Session-Id"] = session_id

                tools_resp = await client.post(
                    entry.url,
                    headers=call_headers,
                    json={
                        "jsonrpc": "2.0",
                        "id": 2,
                        "method": "tools/list",
                        "params": {},
                    },
                )
                tools_resp.raise_for_status()
                tools_body = _parse_jsonrpc_body(tools_resp)
                raw_tools = (tools_body.get("result") or {}).get("tools", [])
                discovered: list[McpDiscoveredToolSchema] = []
                for item in raw_tools:
                    if not isinstance(item, dict) or not item.get("name"):
                        continue
                    t_name = str(item["name"])
                    perm = self.policy.classify_tool(entry, t_name)
                    discovered.append(
                        McpDiscoveredToolSchema(
                            name=t_name,
                            description=str(item.get("description") or ""),
                            mode=perm.mode,
                            permission=perm.permission,
                            input_schema=dict(item.get("inputSchema") or item.get("input_schema") or {}),
                        )
                    )
                latency = int((time.perf_counter() - started) * 1000)
                return McpServerPingResponse(
                    ok=True,
                    server_id=entry.id,
                    latency_ms=latency,
                    tools=discovered,
                    message=f"Kết nối '{entry.name}' thành công ({len(discovered)} công cụ, {latency} ms).",
                )
        except httpx.TimeoutException:
            latency = int((time.perf_counter() - started) * 1000)
            return McpServerPingResponse(
                ok=False,
                server_id=entry.id,
                latency_ms=latency,
                tools=[],
                message=f"Hết thời gian chờ kết nối tới '{entry.name}' (6s).",
            )
        except (httpx.HTTPError, ValueError) as exc:
            latency = int((time.perf_counter() - started) * 1000)
            safe_msg = _redact_secrets(type(exc).__name__, secrets)
            return McpServerPingResponse(
                ok=False,
                server_id=entry.id,
                latency_ms=latency,
                tools=[],
                message=f"Không thể kết nối '{entry.name}' ({safe_msg}).",
            )

    async def call_external_tool(
        self,
        server_id: str,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
        *,
        approved_approval_id: uuid.UUID | str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> dict[str, Any]:
        """Enforce `PermissionPolicy` before invoking remote `tools/call` over Streamable HTTP."""
        entry = self.get_server(server_id)
        if entry is None:
            raise KeyError(f"Unknown MCP server '{server_id}'.")
        if not entry.enabled:
            raise RuntimeError(f"MCP server '{server_id}' is disabled.")

        # Gate BEFORE any network dispatch (raises ApprovalRequiredError for unapproved write/unknown)
        self.policy.authorize_call(
            entry,
            tool_name,
            arguments,
            approved_approval_id=approved_approval_id,
        )

        headers, secrets = self._build_outbound_headers(entry)
        try:
            async with httpx.AsyncClient(timeout=6.0, transport=transport) as client:
                resp = await client.post(
                    entry.url,
                    headers=headers,
                    json={
                        "jsonrpc": "2.0",
                        "id": str(uuid.uuid4()),
                        "method": "tools/call",
                        "params": {
                            "name": tool_name,
                            "arguments": dict(arguments or {}),
                        },
                    },
                )
                resp.raise_for_status()
                body = _parse_jsonrpc_body(resp)
        except (httpx.HTTPError, ValueError) as exc:
            safe_err = _redact_secrets(type(exc).__name__, secrets)
            raise RuntimeError(f"External MCP call '{server_id}.{tool_name}' failed: {safe_err}") from exc

        if "error" in body and body["error"] is not None:
            err_msg = _redact_secrets(str(body["error"].get("message") or body["error"]), secrets)
            raise RuntimeError(f"External MCP error: {err_msg}")
        result = body.get("result")
        return dict(result) if isinstance(result, dict) else {"value": result}
