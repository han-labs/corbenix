"""Pydantic v2 schemas for Corbenix MCP Server, JSON-RPC 2.0, and External Client Registry."""

from datetime import UTC, datetime
from typing import Any, Literal
import uuid
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, field_validator

from app.modules.memory.schemas import validate_http_url

PermissionLiteral = Literal["auto", "ask"]
ToolModeLiteral = Literal["read", "write"]
McpActionLiteral = Literal["update_task", "reschedule_task", "delete_task"]
ProgressStatusLiteral = Literal["running", "waiting_approval", "done", "error", "stalled"]


class McpToolInfoSchema(BaseModel):
    """Tool metadata exposed by `GET /api/v1/mcp/tools`."""

    name: str
    description: str
    permission: PermissionLiteral
    input_schema: dict[str, Any] = Field(default_factory=dict)


class McpToolsDiscoveryResponse(BaseModel):
    """Discovery summary response for `GET /api/v1/mcp/tools`."""

    server_name: str
    protocol_version: str
    endpoint_path: str
    tools: list[McpToolInfoSchema]


class ListTier1TasksArgs(BaseModel):
    """Arguments for `list_tier1_tasks`."""

    include_alerts: bool = True


class SearchContextArgs(BaseModel):
    """Arguments for `search_context`."""

    query: str = Field(min_length=1, max_length=500)
    limit: int = Field(default=5, ge=1, le=20)
    life_area: Literal["work", "study", "personal_project", "life"] | None = None

    @field_validator("query")
    @classmethod
    def _clean_query(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Search query must not be blank.")
        return trimmed


class GetTaskDetailArgs(BaseModel):
    """Arguments for `get_task_detail`."""

    task_id: uuid.UUID


class ProposeTaskUpdateArgs(BaseModel):
    """Arguments for HITL-only write tool `propose_task_update`."""

    action_type: McpActionLiteral
    target_task_id: uuid.UUID
    title: str | None = Field(default=None, min_length=1, max_length=500)
    due_at: datetime | None = None
    status: Literal["open", "in_progress", "done", "archived"] | None = None
    life_area: Literal["work", "study", "personal_project", "life"] | None = None
    reason: str | None = Field(default=None, max_length=500)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("title must not be blank.")
        return trimmed

    @field_validator("due_at")
    @classmethod
    def _ensure_utc_due_at(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=ZoneInfo("Asia/Ho_Chi_Minh")).astimezone(UTC)
        return value.astimezone(UTC)


class ReportAgentProgressArgs(BaseModel):
    """Arguments for `report_agent_progress` hook."""

    tool_name: str = Field(min_length=1, max_length=64)
    session_key: str = Field(min_length=1, max_length=128)
    status: ProgressStatusLiteral
    project_name: str | None = Field(default=None, max_length=128)
    summary: str | None = Field(default=None, max_length=500)

    @field_validator("tool_name", "session_key")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Field must not be blank.")
        return trimmed


class McpServerConfigEntry(BaseModel):
    """Validated entry loaded from `mcp_servers.json`."""

    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=128)
    transport: Literal["streamable_http"] = "streamable_http"
    url: str = Field(min_length=1, max_length=512)
    enabled: bool = False
    default_permission: PermissionLiteral = "ask"
    read_tools: list[str] = Field(default_factory=list)
    write_tools: list[str] = Field(default_factory=list)
    headers_env: dict[str, str] = Field(default_factory=dict)

    @field_validator("id", "name")
    @classmethod
    def _clean_label(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Server identifier/name must not be blank.")
        return trimmed

    @field_validator("url")
    @classmethod
    def _validate_server_url(cls, value: str) -> str:
        validated = validate_http_url(value)
        if not validated:
            raise ValueError("Server URL must not be empty.")
        return validated


class McpServerSummarySchema(BaseModel):
    """Secret-free server summary exposed via `GET /api/v1/mcp/servers`."""

    id: str
    name: str
    transport: Literal["streamable_http"]
    url: str
    enabled: bool
    default_permission: PermissionLiteral
    read_tools: list[str]
    write_tools: list[str]
    status: Literal["configured", "disabled"]


class McpServersListResponse(BaseModel):
    """Response for `GET /api/v1/mcp/servers`."""

    config_path: str
    servers: list[McpServerSummarySchema]


class McpDiscoveredToolSchema(BaseModel):
    """External tool discovered during `ping` with resolved Corbenix PermissionPolicy."""

    name: str
    description: str = ""
    mode: ToolModeLiteral
    permission: PermissionLiteral
    input_schema: dict[str, Any] = Field(default_factory=dict)


class McpServerPingResponse(BaseModel):
    """Response for `POST /api/v1/mcp/servers/{server_id}/ping`."""

    ok: bool
    server_id: str
    latency_ms: int
    tools: list[McpDiscoveredToolSchema] = Field(default_factory=list)
    message: str
