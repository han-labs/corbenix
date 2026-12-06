"""Unit tests for T-014: PermissionPolicy, McpClientRegistry config/secret hygiene, and stdio_bridge."""

import io
import json
from pathlib import Path
import uuid

import httpx
from pydantic import ValidationError
import pytest

from app.modules.mcp.client_registry import ENV_MCP_SERVERS_PATH, McpClientRegistry
from app.modules.mcp.policy import ApprovalRequiredError, PermissionPolicy, ToolPermission
from app.modules.mcp.schemas import McpServerConfigEntry
from app.modules.mcp.stdio_bridge import run_stdio_bridge


def _make_server(
    *,
    enabled: bool = True,
    default_permission: str = "auto",
    read_tools: list[str] | None = None,
    write_tools: list[str] | None = None,
    headers_env: dict[str, str] | None = None,
) -> McpServerConfigEntry:
    return McpServerConfigEntry(
        id="docs-mcp",
        name="Docs MCP",
        transport="streamable_http",
        url="https://docs.local.test/mcp",
        enabled=enabled,
        default_permission=default_permission,  # type: ignore[arg-type]
        read_tools=read_tools if read_tools is not None else ["search_docs", "read_page"],
        write_tools=write_tools if write_tools is not None else ["write_note"],
        headers_env=headers_env if headers_env is not None else {},
    )


def test_permission_policy_classifies_read_write_and_default_deny_unknown() -> None:
    """Unknown/unlisted tools MUST default to `ask` even if `default_permission == 'auto'`."""
    server = _make_server(
        default_permission="auto",
        read_tools=["search_docs", "read_page", "ambiguous_tool"],
        write_tools=["write_note", "ambiguous_tool"],
    )
    policy = PermissionPolicy()

    assert policy.classify_tool(server, "search_docs") == ToolPermission("read", "auto")
    assert policy.classify_tool(server, "read_page") == ToolPermission("read", "auto")
    assert policy.classify_tool(server, "write_note") == ToolPermission("write", "ask")
    # Write list takes precedence over read list when listed in both
    assert policy.classify_tool(server, "ambiguous_tool") == ToolPermission("write", "ask")
    # Unknown/unlisted tools NEVER default to auto
    assert policy.classify_tool(server, "delete_database") == ToolPermission("write", "ask")
    assert policy.classify_tool(server, "   ") == ToolPermission("write", "ask")


def test_authorize_call_blocks_write_and_unknown_until_approved() -> None:
    """Write and unlisted external tools raise `ApprovalRequiredError` unless approved."""
    server = _make_server()
    policy = PermissionPolicy()

    assert policy.authorize_call(server, "search_docs", {"q": "pgvector"}) == ToolPermission(
        "read", "auto"
    )

    with pytest.raises(ApprovalRequiredError) as err_write:
        policy.authorize_call(server, "write_note", {"text": "hi"})
    assert err_write.value.requires_approval is True
    assert err_write.value.permission == "ask"

    with pytest.raises(ApprovalRequiredError):
        policy.authorize_call(server, "unlisted_tool", {})

    with pytest.raises(ApprovalRequiredError):
        policy.authorize_call(server, "write_note", {}, approved_approval_id="   ")

    perm = policy.authorize_call(server, "write_note", {}, approved_approval_id=uuid.uuid4())
    assert perm == ToolPermission("write", "ask")


async def test_client_registry_config_validation_missing_file_and_no_secret_leak(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Registry handles missing file gracefully, rejects unsafe URLs, and redacts header secrets."""
    missing = tmp_path / "does_not_exist.json"
    monkeypatch.setenv(ENV_MCP_SERVERS_PATH, str(missing))
    assert McpClientRegistry().load_servers() == []

    # Reject unsafe URL schemes
    with pytest.raises(ValidationError):
        McpServerConfigEntry(
            id="bad",
            name="Bad",
            url="javascript:alert(1)",
        )
    with pytest.raises(ValidationError):
        McpServerConfigEntry(
            id="bad-file",
            name="Bad File",
            url="file:///etc/passwd",
        )

    secret_val = "super-secret-external-mcp-token-999"
    monkeypatch.setenv("TEST_EXT_MCP_SECRET", f"Bearer {secret_val}")
    cfg_file = tmp_path / "mcp_servers.json"
    cfg_file.write_text(
        json.dumps(
            {
                "servers": [
                    {
                        "id": "ext-1",
                        "name": "External Test",
                        "transport": "streamable_http",
                        "url": "https://ext.mcp.local/rpc",
                        "enabled": True,
                        "default_permission": "ask",
                        "read_tools": ["ping_docs"],
                        "write_tools": ["mutate_docs"],
                        "headers_env": {"Authorization": "TEST_EXT_MCP_SECRET"},
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    registry = McpClientRegistry(config_path=cfg_file)
    resolved_path, summaries = registry.list_servers()
    assert resolved_path == str(cfg_file)
    assert len(summaries) == 1
    serialized = summaries[0].model_dump_json()
    assert secret_val not in serialized
    assert "TEST_EXT_MCP_SECRET" not in serialized

    def failing_transport(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"Connection refused with {secret_val}", request=request)

    with pytest.raises(RuntimeError) as call_err:
        await registry.call_external_tool(
            "ext-1",
            "ping_docs",
            {},
            transport=httpx.MockTransport(failing_transport),
        )
    assert secret_val not in str(call_err.value)


def test_stdio_bridge_forwards_jsonrpc_and_handles_notifications_and_errors() -> None:
    """Stdio bridge reads stdin JSON lines, posts with Bearer auth, and formats errors safely."""
    seen_calls: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer test-bridge-token"
        body = json.loads(request.content.decode("utf-8"))
        seen_calls.append(body)
        if body.get("method") == "notifications/initialized":
            return httpx.Response(202)
        if body.get("method") == "trigger_503":
            return httpx.Response(503, text="Upstream down")
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": body["id"], "result": {"ok": True}})

    stdin_lines = "\n".join(
        [
            "",
            json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}),
            json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}),
            "{not valid json",
            json.dumps({"jsonrpc": "2.0", "id": 9, "method": "trigger_503"}),
            "",
        ]
    ) + "\n"

    stdin = io.StringIO(stdin_lines)
    stdout = io.StringIO()
    exit_code = run_stdio_bridge(
        stdin,
        stdout,
        url="http://localhost:8000/api/v1/mcp",
        token="test-bridge-token",
        transport=httpx.MockTransport(handler),
    )
    assert exit_code == 0
    assert len(seen_calls) == 3

    out_lines = [json.loads(line) for line in stdout.getvalue().splitlines() if line.strip()]
    assert len(out_lines) == 3
    assert out_lines[0] == {"jsonrpc": "2.0", "id": 1, "result": {"ok": True}}
    assert out_lines[1]["error"]["code"] == -32700
    assert out_lines[2]["id"] == 9
    assert out_lines[2]["error"]["code"] == -32000
    assert "503" in out_lines[2]["error"]["message"]
