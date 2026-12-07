"""Default-deny MCP permission policy: `read` -> `auto`, `write`/unknown -> `ask`."""

from dataclasses import dataclass
from typing import Any
import uuid

from app.modules.mcp.schemas import McpServerConfigEntry, PermissionLiteral, ToolModeLiteral


@dataclass(frozen=True)
class ToolPermission:
    """Resolved execution gate for an external MCP tool call."""

    mode: ToolModeLiteral
    permission: PermissionLiteral


class ApprovalRequiredError(PermissionError):
    """Raised when an external `write` or unlisted MCP tool is invoked without HITL approval."""

    requires_approval: bool = True

    def __init__(self, server_id: str, tool_name: str, permission: ToolPermission) -> None:
        self.server_id = server_id
        self.tool_name = tool_name
        self.mode = permission.mode
        self.permission = permission.permission
        super().__init__(
            f"External MCP tool '{server_id}.{tool_name}' requires explicit approval "
            f"(mode={permission.mode}, permission={permission.permission})."
        )


class PermissionPolicy:
    """Evaluates external MCP tools with strict default-deny semantics."""

    @staticmethod
    def classify_tool(server: McpServerConfigEntry, tool_name: str) -> ToolPermission:
        """Classify `tool_name` for `server`. Write list takes precedence; unknown defaults to `ask`."""
        cleaned = tool_name.strip()
        if not cleaned or cleaned in server.write_tools:
            return ToolPermission(mode="write", permission="ask")
        if cleaned in server.read_tools:
            return ToolPermission(mode="read", permission="auto")
        # Default-safe: unknown/unlisted tools MUST require explicit HITL approval, never auto-run.
        return ToolPermission(mode="write", permission="ask")

    def authorize_call(
        self,
        server: McpServerConfigEntry,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
        *,
        approved_approval_id: uuid.UUID | str | None = None,
    ) -> ToolPermission:
        """Authorize call or raise `ApprovalRequiredError` before any network dispatch."""
        _ = arguments  # reserved for future argument-level scoping without bypassing read/write gate
        perm = self.classify_tool(server, tool_name)
        if perm.permission == "auto":
            return perm

        approval_str = str(approved_approval_id).strip() if approved_approval_id is not None else ""
        if not approval_str:
            raise ApprovalRequiredError(server.id, tool_name, perm)
        return perm
