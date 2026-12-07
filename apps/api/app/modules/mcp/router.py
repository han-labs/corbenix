"""Authenticated MCP Streamable HTTP JSON-RPC 2.0 & External Registry REST endpoints."""

import json

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.mcp.client_registry import McpClientRegistry
from app.modules.mcp.schemas import (
    McpServerPingResponse,
    McpServersListResponse,
    McpToolsDiscoveryResponse,
)
from app.modules.mcp.server import (
    MCP_PROTOCOL_VERSION,
    MCP_SERVER_NAME,
    MCP_TOOL_DEFINITIONS,
    CorbenixMcpServer,
)

router = APIRouter(
    prefix="/api/v1/mcp",
    tags=["mcp"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.post("")
async def mcp_streamable_http_endpoint(
    request: Request,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Standard Streamable HTTP JSON-RPC 2.0 MCP Server endpoint."""
    raw_body = await request.body()
    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JSONResponse(
            status_code=200,
            content={
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": -32700, "message": "Parse error: invalid JSON."},
            },
        )

    server = CorbenixMcpServer(
        session,
        settings=settings,
        user_id=settings.corbenix_default_user_id,
    )
    rpc_response, http_status = await server.dispatch_rpc(payload)
    if rpc_response is None:
        return Response(status_code=http_status)
    return JSONResponse(status_code=http_status, content=rpc_response)


@router.get("/tools", response_model=McpToolsDiscoveryResponse)
async def list_corbenix_mcp_tools() -> McpToolsDiscoveryResponse:
    """Convenience discovery summary of Corbenix MCP tools & permissions for Web UI."""
    return McpToolsDiscoveryResponse(
        server_name=MCP_SERVER_NAME,
        protocol_version=MCP_PROTOCOL_VERSION,
        endpoint_path="/api/v1/mcp",
        tools=list(MCP_TOOL_DEFINITIONS),
    )


@router.get("/servers", response_model=McpServersListResponse)
async def list_external_mcp_servers() -> McpServersListResponse:
    """Return external MCP server definitions (secrets omitted) loaded from `mcp_servers.json`."""
    config_path, servers = McpClientRegistry().list_servers()
    return McpServersListResponse(config_path=config_path, servers=servers)


@router.post("/servers/{server_id}/ping", response_model=McpServerPingResponse)
async def ping_external_mcp_server(server_id: str) -> McpServerPingResponse:
    """Live probe external MCP server with `initialize` + `tools/list` and classify tool gates."""
    result = await McpClientRegistry().ping_server(server_id)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Không tìm thấy máy chủ MCP '{server_id}'.",
        )
    return result
