"""Integration tests for T-014 (Phase 2 F2.2): Bidirectional MCP Server, Client Registry & HITL Gate."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
import json
from pathlib import Path
import uuid

import httpx
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.main import app as fastapi_app
from app.modules.agent_config.models import AgentConfig
from app.modules.approvals.models import PendingApproval
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.approvals.service import set_graph_resumer
from app.modules.mcp import (
    ApprovalRequiredError,
    McpClientRegistry,
    set_approval_notifier as set_mcp_approval_notifier,
    set_progress_reporter,
)
from app.modules.memory.models import ContextItem
from app.modules.planning.models import Task
from app.modules.telemetry.models import AgentTrace, LlmUsageLog

TEST_TOKEN = "test-corbenix-t014-token"


@pytest.fixture
async def isolated_client(
    db_session: AsyncSession,
) -> AsyncIterator[tuple[AsyncClient, uuid.UUID, dict[str, str], Settings]]:
    """Isolated HTTPX client scoped to a disposable user_id with clean DB teardown."""
    test_user_id = uuid.uuid4()
    test_settings = Settings(
        corbenix_api_token=TEST_TOKEN,
        corbenix_default_user_id=test_user_id,
        cors_origins="http://localhost:5173",
        llm_provider="stub",
        embedding_provider="stub",
        stt_provider="stub",
        timezone="Asia/Ho_Chi_Minh",
    )
    fastapi_app.dependency_overrides[get_settings] = lambda: test_settings
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    transport = ASGITransport(app=fastapi_app)
    try:
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client, test_user_id, headers, test_settings
    finally:
        fastapi_app.dependency_overrides.clear()
        await db_session.rollback()
        for model in (PendingApproval, ContextItem, Task, AgentConfig, AgentTrace, LlmUsageLog):
            await db_session.execute(delete(model).where(model.user_id == test_user_id))
        await db_session.commit()


async def _rpc_call(
    client: AsyncClient,
    headers: dict[str, str],
    method: str,
    params: dict[str, object] | None = None,
    rpc_id: int = 1,
) -> httpx.Response:
    return await client.post(
        "/api/v1/mcp",
        json={"jsonrpc": "2.0", "id": rpc_id, "method": method, "params": params or {}},
        headers=headers,
    )


# ------------------------------------------------------------------ AC-T014-01


async def test_mcp_server_auth_jsonrpc_protocol_and_errors(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """AC-T014-01: Auth 401, initialize/ping/tools/list/GET tools, and JSON-RPC error codes."""
    client, _user_id, headers, _settings = isolated_client

    # Bearer auth required across all MCP endpoints
    assert (await client.post("/api/v1/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"})).status_code == 401
    assert (await client.get("/api/v1/mcp/tools")).status_code == 401
    assert (await client.get("/api/v1/mcp/servers")).status_code == 401
    assert (await client.post("/api/v1/mcp/servers/local-docs-mcp/ping")).status_code == 401

    # initialize
    init_res = await _rpc_call(client, headers, "initialize", {"protocolVersion": "2025-03-26"})
    assert init_res.status_code == 200
    init_body = init_res.json()["result"]
    assert init_body["protocolVersion"] == "2025-03-26"
    assert init_body["serverInfo"]["name"] == "corbenix-mcp"

    # notification -> 202 empty ack
    notif = await client.post(
        "/api/v1/mcp",
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
        headers=headers,
    )
    assert notif.status_code == 202

    # ping -> {}
    ping_res = await _rpc_call(client, headers, "ping")
    assert ping_res.status_code == 200
    assert ping_res.json()["result"] == {}

    # tools/list + GET /api/v1/mcp/tools
    tools_rpc = await _rpc_call(client, headers, "tools/list")
    assert tools_rpc.status_code == 200
    rpc_tools = {t["name"]: t for t in tools_rpc.json()["result"]["tools"]}
    assert set(rpc_tools.keys()) == {
        "list_tier1_tasks",
        "search_context",
        "get_task_detail",
        "propose_task_update",
        "report_agent_progress",
    }
    assert rpc_tools["list_tier1_tasks"]["x-permission"] == "auto"
    assert rpc_tools["search_context"]["x-permission"] == "auto"
    assert rpc_tools["get_task_detail"]["x-permission"] == "auto"
    assert rpc_tools["report_agent_progress"]["x-permission"] == "auto"
    assert rpc_tools["propose_task_update"]["x-permission"] == "ask"

    rest_tools = await client.get("/api/v1/mcp/tools", headers=headers)
    assert rest_tools.status_code == 200
    rest_body = rest_tools.json()
    assert rest_body["endpoint_path"] == "/api/v1/mcp"
    assert len(rest_body["tools"]) == 5

    # Unknown method -> -32601; unknown tool -> -32602; invalid JSON -> -32700
    unknown_meth = await _rpc_call(client, headers, "tools/does_not_exist")
    assert unknown_meth.json()["error"]["code"] == -32601

    unknown_tool = await _rpc_call(client, headers, "tools/call", {"name": "drop_tables", "arguments": {}})
    assert unknown_tool.json()["error"]["code"] == -32602

    bad_json = await client.post(
        "/api/v1/mcp",
        content=b"{not-json",
        headers={**headers, "Content-Type": "application/json"},
    )
    assert bad_json.status_code == 200
    assert bad_json.json()["error"]["code"] == -32700


# ------------------------------------------------------------------ AC-T014-02


async def test_mcp_read_tools_return_real_db_and_hybrid_search_data(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """AC-T014-02: `list_tier1_tasks`, `search_context`, and `get_task_detail` query live DB + Hybrid Search."""
    client, _user_id, headers, _settings = isolated_client

    created = await client.post(
        "/api/v1/tasks",
        json={
            "title": "Hoàn thiện tài liệu MCP Server cho Corbenix",
            "description": "Đặc tả JSON-RPC 2.0 Streamable HTTP và HITL gate",
            "life_area": "personal_project",
            "is_important": True,
            "tier1_pinned": True,
        },
        headers=headers,
    )
    assert created.status_code == 201
    task_id = created.json()["id"]

    ctx_res = await client.post(
        "/api/v1/context-items",
        json={
            "title": "Ghi chú chuẩn Streamable HTTP MCP",
            "content": "Sử dụng endpoint POST /api/v1/mcp với Bearer token xác thực.",
            "source_url": "https://modelcontextprotocol.io/specification",
            "life_area": "personal_project",
            "task_id": task_id,
        },
        headers=headers,
    )
    assert ctx_res.status_code == 201

    # 1. list_tier1_tasks
    t1_res = await _rpc_call(
        client,
        headers,
        "tools/call",
        {"name": "list_tier1_tasks", "arguments": {"include_alerts": True}},
    )
    t1_payload = t1_res.json()["result"]
    assert t1_payload["isError"] is False
    t1_data = t1_payload["structuredContent"]
    assert t1_data["open_total"] == 1
    assert t1_data["tier1"][0]["id"] == task_id
    assert "alerts" in t1_data

    # 2. search_context (Hybrid Search)
    search_res = await _rpc_call(
        client,
        headers,
        "tools/call",
        {
            "name": "search_context",
            "arguments": {"query": "Streamable HTTP MCP", "limit": 5, "life_area": "personal_project"},
        },
    )
    s_payload = search_res.json()["result"]
    assert s_payload["isError"] is False
    s_data = s_payload["structuredContent"]
    assert s_data["count"] >= 1
    assert s_data["items"][0]["source_url"] == "https://modelcontextprotocol.io/specification"

    # 3. get_task_detail (found + 404 not-found error flag)
    det_res = await _rpc_call(
        client,
        headers,
        "tools/call",
        {"name": "get_task_detail", "arguments": {"task_id": task_id}},
    )
    det_payload = det_res.json()["result"]
    assert det_payload["isError"] is False
    assert det_payload["structuredContent"]["id"] == task_id
    assert det_payload["structuredContent"]["title"] == "Hoàn thiện tài liệu MCP Server cho Corbenix"

    miss_res = await _rpc_call(
        client,
        headers,
        "tools/call",
        {"name": "get_task_detail", "arguments": {"task_id": str(uuid.uuid4())}},
    )
    assert miss_res.json()["result"]["isError"] is True


# ------------------------------------------------------------------ AC-T014-03


async def test_mcp_propose_task_update_hitl_never_mutates_directly_and_triggers_notifier(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T014-03: `propose_task_update` creates `PendingApproval`, fires notifier, NEVER directly mutates `tasks`."""
    client, user_id, headers, _settings = isolated_client

    orig_due = datetime(2026, 12, 8, 9, 0, tzinfo=UTC)
    created = await client.post(
        "/api/v1/tasks",
        json={
            "title": "Chuẩn bị bản demo Phase 2",
            "life_area": "work",
            "due_at": orig_due.isoformat(),
        },
        headers=headers,
    )
    assert created.status_code == 201
    task_id = uuid.UUID(created.json()["id"])

    notified_ids: list[uuid.UUID] = []

    async def fake_notifier(approval: PendingApprovalSchema) -> None:
        notified_ids.append(approval.id)

    set_mcp_approval_notifier(fake_notifier)
    try:
        new_due = orig_due + timedelta(days=2)
        prop_res = await _rpc_call(
            client,
            headers,
            "tools/call",
            {
                "name": "propose_task_update",
                "arguments": {
                    "action_type": "reschedule_task",
                    "target_task_id": str(task_id),
                    "due_at": new_due.isoformat(),
                    "reason": "Cần thêm thời gian kiểm thử tích hợp",
                },
            },
        )
        prop_body = prop_res.json()["result"]
        assert prop_body["isError"] is False
        receipt = prop_body["structuredContent"]
        assert receipt["status"] == "pending_approval"
        assert receipt["action_type"] == "reschedule_task"
        approval_id = uuid.UUID(receipt["approval_id"])
        assert notified_ids == [approval_id]

        # Target `tasks` row MUST remain 100% untouched in DB before approval
        db_session.expire_all()
        db_task = (
            await db_session.execute(select(Task).where(Task.id == task_id, Task.user_id == user_id))
        ).scalar_one()
        assert db_task.due_at == orig_due
        assert db_task.title == "Chuẩn bị bản demo Phase 2"

        db_approval = (
            await db_session.execute(
                select(PendingApproval).where(PendingApproval.id == approval_id)
            )
        ).scalar_one()
        assert db_approval.status == "pending"
        assert db_approval.target_task_id == task_id
        assert db_approval.thread_id.startswith("mcp-")

        # Nonexistent task fails cleanly and creates ZERO orphan approval
        missing_prop = await _rpc_call(
            client,
            headers,
            "tools/call",
            {
                "name": "propose_task_update",
                "arguments": {
                    "action_type": "delete_task",
                    "target_task_id": str(uuid.uuid4()),
                },
            },
        )
        assert missing_prop.json()["result"]["isError"] is True
        all_approvals = (
            await db_session.execute(
                select(PendingApproval).where(PendingApproval.user_id == user_id)
            )
        ).scalars().all()
        assert len(all_approvals) == 1

        # Verify approving via `POST /api/v1/approvals/{id}/resolve` applies cleanly once `_resume_approval_graph` is wired
        from app.agent_routers import _resume_approval_graph

        set_graph_resumer(_resume_approval_graph)
        resolve_res = await client.post(
            f"/api/v1/approvals/{approval_id}/resolve",
            json={"decision": "approved", "source": "web"},
            headers=headers,
        )
        assert resolve_res.status_code == 200
        assert resolve_res.json()["status"] == "approved"

        db_session.expire_all()
        updated_task = (
            await db_session.execute(select(Task).where(Task.id == task_id))
        ).scalar_one()
        assert updated_task.due_at == new_due
    finally:
        set_mcp_approval_notifier(None)


# ------------------------------------------------------------------ AC-T014-04 & AC-T014-05


async def test_mcp_report_agent_progress_standby_and_wired_hook(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """`report_agent_progress` succeeds cleanly when unwired and invokes hook when wired."""
    client, user_id, headers, _settings = isolated_client

    set_progress_reporter(None)
    res_unwired = await _rpc_call(
        client,
        headers,
        "tools/call",
        {
            "name": "report_agent_progress",
            "arguments": {
                "tool_name": "codex",
                "session_key": "sess-01",
                "status": "running",
                "summary": "Running unit tests",
            },
        },
    )
    unwired_data = res_unwired.json()["result"]["structuredContent"]
    assert unwired_data["accepted"] is True
    assert unwired_data["mode"] == "standby_unwired"

    seen: list[dict[str, object]] = []

    async def fake_reporter(event: dict[str, object]) -> dict[str, object]:
        seen.append(event)
        return {"recorded": True, "session_key": event["session_key"]}

    set_progress_reporter(fake_reporter)
    try:
        res_wired = await _rpc_call(
            client,
            headers,
            "tools/call",
            {
                "name": "report_agent_progress",
                "arguments": {
                    "tool_name": "claude_code",
                    "session_key": "sess-02",
                    "status": "waiting_approval",
                    "project_name": "corbenix",
                    "summary": "Chờ duyệt thay đổi DB",
                },
            },
        )
        wired_data = res_wired.json()["result"]["structuredContent"]
        assert wired_data["accepted"] is True
        assert wired_data["mode"] == "wired"
        assert len(seen) == 1
        assert seen[0]["user_id"] == str(user_id)
        assert seen[0]["status"] == "waiting_approval"
    finally:
        set_progress_reporter(None)


async def test_mcp_client_registry_rest_ping_and_permission_enforcement(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    tmp_path: Path,
) -> None:
    """AC-T014-05: `/servers` + `/ping` REST + mocked external tool ping + PermissionPolicy call gate."""
    client, _user_id, headers, _settings = isolated_client

    # Default bundled/root config lists local-docs-mcp disabled; ping returns ok=False safely without network
    servers_res = await client.get("/api/v1/mcp/servers", headers=headers)
    assert servers_res.status_code == 200
    servers_body = servers_res.json()
    assert len(servers_body["servers"]) >= 1
    first = servers_body["servers"][0]
    assert first["id"] == "local-docs-mcp"
    assert first["enabled"] is False

    disabled_ping = await client.post("/api/v1/mcp/servers/local-docs-mcp/ping", headers=headers)
    assert disabled_ping.status_code == 200
    assert disabled_ping.json()["ok"] is False

    unknown_ping = await client.post("/api/v1/mcp/servers/does-not-exist/ping", headers=headers)
    assert unknown_ping.status_code == 404

    # Enabled server registry test with MockTransport verifying initialize + tools/list + call gating
    cfg_file = tmp_path / "mcp_servers.json"
    cfg_file.write_text(
        json.dumps(
            {
                "servers": [
                    {
                        "id": "ext-tools",
                        "name": "Mock Remote MCP",
                        "transport": "streamable_http",
                        "url": "https://remote.mcp.local/rpc",
                        "enabled": True,
                        "default_permission": "ask",
                        "read_tools": ["read_docs"],
                        "write_tools": ["write_file"],
                        "headers_env": {},
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    outbound_methods: list[str] = []

    def mcp_transport(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        method = body["method"]
        outbound_methods.append(method)
        if method == "initialize":
            return httpx.Response(
                200,
                headers={"Mcp-Session-Id": "sess-remote-1"},
                json={"jsonrpc": "2.0", "id": body["id"], "result": {"protocolVersion": "2025-03-26"}},
            )
        if method == "tools/list":
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": body["id"],
                    "result": {
                        "tools": [
                            {"name": "read_docs", "description": "Read docs"},
                            {"name": "write_file", "description": "Write file"},
                            {"name": "mystery_tool", "description": "Unlisted external tool"},
                        ]
                    },
                },
            )
        if method == "tools/call":
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": body["id"],
                    "result": {"content": [{"type": "text", "text": "done"}]},
                },
            )
        raise AssertionError(f"Unexpected method {method}")

    registry = McpClientRegistry(config_path=cfg_file)
    ping_out = await registry.ping_server("ext-tools", transport=httpx.MockTransport(mcp_transport))
    assert ping_out is not None and ping_out.ok is True
    tools_map = {t.name: t for t in ping_out.tools}
    assert tools_map["read_docs"].mode == "read" and tools_map["read_docs"].permission == "auto"
    assert tools_map["write_file"].mode == "write" and tools_map["write_file"].permission == "ask"
    assert tools_map["mystery_tool"].mode == "write" and tools_map["mystery_tool"].permission == "ask"

    # Unapproved write/unknown tool MUST raise ApprovalRequiredError BEFORE making ANY HTTP call
    calls_before = len(outbound_methods)
    with pytest.raises(ApprovalRequiredError):
        await registry.call_external_tool(
            "ext-tools", "write_file", {"path": "x.txt"}, transport=httpx.MockTransport(mcp_transport)
        )
    with pytest.raises(ApprovalRequiredError):
        await registry.call_external_tool(
            "ext-tools", "mystery_tool", {}, transport=httpx.MockTransport(mcp_transport)
        )
    assert len(outbound_methods) == calls_before

    # Read tool runs automatically; write tool runs when explicit approval ID supplied
    read_res = await registry.call_external_tool(
        "ext-tools", "read_docs", {"q": "fast"}, transport=httpx.MockTransport(mcp_transport)
    )
    assert "content" in read_res

    write_res = await registry.call_external_tool(
        "ext-tools",
        "write_file",
        {"path": "ok.txt"},
        approved_approval_id=uuid.uuid4(),
        transport=httpx.MockTransport(mcp_transport),
    )
    assert "content" in write_res
