"""Corbenix MCP Server JSON-RPC 2.0 dispatcher + pluggable progress/approval hooks (`INV-5` clean)."""

from collections.abc import Awaitable, Callable
from dataclasses import asdict
from datetime import UTC, datetime
import inspect
import json
import logging
from typing import Any
import uuid

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import LLMRouter
from app.modules.agent_config.service import AgentConfigService
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.approvals.service import ApprovalService
from app.modules.mcp.schemas import (
    GetTaskDetailArgs,
    ListTier1TasksArgs,
    McpToolInfoSchema,
    ProposeTaskUpdateArgs,
    ReportAgentProgressArgs,
    SearchContextArgs,
)
from app.modules.memory.service import MemoryService
from app.modules.planning.router import get_task as get_planning_task_detail
from app.modules.planning.service import LIFE_AREAS, PlanningService
from app.modules.telemetry.service import TelemetryService

logger = logging.getLogger(__name__)

MCP_PROTOCOL_VERSION = "2025-03-26"
MCP_SERVER_NAME = "corbenix-mcp"

ProgressReporter = Callable[[dict[str, Any]], Any]
McpApprovalNotifier = Callable[[PendingApprovalSchema], Awaitable[None]]

_progress_reporter: ProgressReporter | None = None
_mcp_approval_notifier: McpApprovalNotifier | None = None


def set_progress_reporter(reporter: ProgressReporter | None) -> None:
    """Bind external watchdog progress reporter hook (wired in Wave P2-2 without breaking INV-5)."""
    global _progress_reporter
    _progress_reporter = reporter


def get_progress_reporter() -> ProgressReporter | None:
    """Return currently wired progress reporter callback, if any."""
    return _progress_reporter


def set_approval_notifier(notifier: McpApprovalNotifier | None) -> None:
    """Bind async HITL notification callback invoked when `propose_task_update` creates a proposal."""
    global _mcp_approval_notifier
    _mcp_approval_notifier = notifier


MCP_TOOL_DEFINITIONS: list[McpToolInfoSchema] = [
    McpToolInfoSchema(
        name="list_tier1_tasks",
        description=(
            "List top Tier 1 focus tasks, open count, today's completions, and optional overload/stale alerts."
        ),
        permission="auto",
        input_schema={
            "type": "object",
            "properties": {
                "include_alerts": {
                    "type": "boolean",
                    "default": True,
                    "description": "Include overload_days and stale_tasks warnings.",
                }
            },
            "additionalProperties": False,
        },
    ),
    McpToolInfoSchema(
        name="search_context",
        description=(
            "Run Vietnamese Hybrid Search (unaccent FTS + pgvector cosine + RRF k=60) on Corbenix memory."
        ),
        permission="auto",
        input_schema={
            "type": "object",
            "properties": {
                "query": {"type": "string", "minLength": 1, "maxLength": 500},
                "limit": {"type": "integer", "minimum": 1, "maximum": 20, "default": 5},
                "life_area": {
                    "type": "string",
                    "enum": ["work", "study", "personal_project", "life"],
                },
            },
            "required": ["query"],
            "additionalProperties": False,
        },
    ),
    McpToolInfoSchema(
        name="get_task_detail",
        description="Retrieve full details for a single task and its assembled Context Pack.",
        permission="auto",
        input_schema={
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "format": "uuid"},
            },
            "required": ["task_id"],
            "additionalProperties": False,
        },
    ),
    McpToolInfoSchema(
        name="propose_task_update",
        description=(
            "HITL-only write gate: proposes updating, rescheduling, or deleting a task via PendingApproval. "
            "Never modifies tasks directly without user approval."
        ),
        permission="ask",
        input_schema={
            "type": "object",
            "properties": {
                "action_type": {
                    "type": "string",
                    "enum": ["update_task", "reschedule_task", "delete_task"],
                },
                "target_task_id": {"type": "string", "format": "uuid"},
                "title": {"type": "string", "minLength": 1, "maxLength": 500},
                "due_at": {"type": "string", "format": "date-time"},
                "status": {
                    "type": "string",
                    "enum": ["open", "in_progress", "done", "archived"],
                },
                "life_area": {
                    "type": "string",
                    "enum": ["work", "study", "personal_project", "life"],
                },
                "reason": {"type": "string", "maxLength": 500},
            },
            "required": ["action_type", "target_task_id"],
            "additionalProperties": False,
        },
    ),
    McpToolInfoSchema(
        name="report_agent_progress",
        description="Report local coding agent status/progress into Corbenix Watchdog hook.",
        permission="auto",
        input_schema={
            "type": "object",
            "properties": {
                "tool_name": {"type": "string", "minLength": 1, "maxLength": 64},
                "session_key": {"type": "string", "minLength": 1, "maxLength": 128},
                "status": {
                    "type": "string",
                    "enum": ["running", "waiting_approval", "done", "error", "stalled"],
                },
                "project_name": {"type": "string", "maxLength": 128},
                "summary": {"type": "string", "maxLength": 500},
            },
            "required": ["tool_name", "session_key", "status"],
            "additionalProperties": False,
        },
    ),
]

_TOOLS_BY_NAME: dict[str, McpToolInfoSchema] = {t.name: t for t in MCP_TOOL_DEFINITIONS}


def _json_safe(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    return value


def _build_proposal_summary(args: ProposeTaskUpdateArgs, task_title: str) -> str:
    label = f"'{task_title}'"
    if args.action_type == "delete_task":
        base = f"Đề xuất xóa việc {label}"
    elif args.action_type == "reschedule_task":
        when = args.due_at.isoformat() if args.due_at else "lịch mới"
        base = f"Đề xuất dời hạn việc {label} sang {when}"
    else:
        changes: list[str] = []
        if args.title:
            changes.append(f"tên='{args.title}'")
        if args.status:
            changes.append(f"trạng thái={args.status}")
        if args.life_area:
            changes.append(f"nhóm={args.life_area}")
        if args.due_at:
            changes.append(f"hạn={args.due_at.isoformat()}")
        detail = ", ".join(changes) if changes else "nội dung"
        base = f"Đề xuất cập nhật việc {label} ({detail})"
    if args.reason:
        return f"{base} — Lý do: {args.reason}"
    return base


class CorbenixMcpServer:
    """Handles MCP JSON-RPC 2.0 requests using only Corbenix domain Services (`INV-5` compliant)."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
    ) -> None:
        base_settings = settings or get_settings()
        self._user_id = user_id or base_settings.corbenix_default_user_id
        self._settings = (
            base_settings
            if base_settings.corbenix_default_user_id == self._user_id
            else base_settings.model_copy(update={"corbenix_default_user_id": self._user_id})
        )
        self._session = session

    async def dispatch_rpc(self, payload: dict[str, Any]) -> tuple[dict[str, Any] | None, int]:
        """Dispatch a parsed JSON-RPC 2.0 request and return `(response_dict | None, http_status)`."""
        if not isinstance(payload, dict) or payload.get("jsonrpc") != "2.0" or not isinstance(payload.get("method"), str):
            return (
                {
                    "jsonrpc": "2.0",
                    "id": payload.get("id") if isinstance(payload, dict) else None,
                    "error": {"code": -32600, "message": "Invalid Request"},
                },
                200,
            )

        rpc_id = payload.get("id")
        method = payload["method"]
        params = payload.get("params")

        if method == "notifications/initialized":
            if rpc_id is None:
                return None, 202
            return {"jsonrpc": "2.0", "id": rpc_id, "result": {}}, 200

        if method == "initialize":
            return (
                {
                    "jsonrpc": "2.0",
                    "id": rpc_id,
                    "result": {
                        "protocolVersion": MCP_PROTOCOL_VERSION,
                        "serverInfo": {
                            "name": MCP_SERVER_NAME,
                            "version": self._settings.app_version,
                        },
                        "capabilities": {"tools": {"listChanged": False}},
                    },
                },
                200,
            )

        if method == "ping":
            return {"jsonrpc": "2.0", "id": rpc_id, "result": {}}, 200

        if method == "tools/list":
            tools_payload = [
                {
                    "name": t.name,
                    "description": t.description,
                    "inputSchema": t.input_schema,
                    "x-permission": t.permission,
                }
                for t in MCP_TOOL_DEFINITIONS
            ]
            return {"jsonrpc": "2.0", "id": rpc_id, "result": {"tools": tools_payload}}, 200

        if method == "tools/call":
            if not isinstance(params, dict) or not isinstance(params.get("name"), str):
                return (
                    {
                        "jsonrpc": "2.0",
                        "id": rpc_id,
                        "error": {"code": -32602, "message": "Invalid params: 'name' is required."},
                    },
                    200,
                )
            tool_name = params["name"].strip()
            arguments = params.get("arguments")
            if arguments is None:
                arguments = {}
            if not isinstance(arguments, dict) or tool_name not in _TOOLS_BY_NAME:
                return (
                    {
                        "jsonrpc": "2.0",
                        "id": rpc_id,
                        "error": {
                            "code": -32602,
                            "message": f"Invalid params or unknown tool '{tool_name}'.",
                        },
                    },
                    200,
                )
            call_result = await self.call_tool(tool_name, arguments)
            return {"jsonrpc": "2.0", "id": rpc_id, "result": call_result}, 200

        return (
            {
                "jsonrpc": "2.0",
                "id": rpc_id,
                "error": {"code": -32601, "message": f"Method not found: {method}"},
            },
            200,
        )

    async def call_tool(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        """Execute a registered MCP tool cleanly returning MCP `content` + `structuredContent`."""
        try:
            if tool_name == "list_tier1_tasks":
                data = await self._tool_list_tier1_tasks(ListTier1TasksArgs.model_validate(arguments))
            elif tool_name == "search_context":
                data = await self._tool_search_context(SearchContextArgs.model_validate(arguments))
            elif tool_name == "get_task_detail":
                data = await self._tool_get_task_detail(GetTaskDetailArgs.model_validate(arguments))
            elif tool_name == "propose_task_update":
                data = await self._tool_propose_task_update(ProposeTaskUpdateArgs.model_validate(arguments))
            elif tool_name == "report_agent_progress":
                data = await self._tool_report_agent_progress(
                    ReportAgentProgressArgs.model_validate(arguments)
                )
            else:
                return self._error_result(f"Unknown tool '{tool_name}'.")
            return self._ok_result(data)
        except ValidationError as exc:
            return self._error_result(f"Validation error: {exc.errors()[0].get('msg', str(exc))}")
        except ValueError as exc:
            return self._error_result(str(exc))
        except HTTPException as exc:
            return self._error_result(str(exc.detail))

    @staticmethod
    def _ok_result(structured: dict[str, Any]) -> dict[str, Any]:
        safe = _json_safe(structured)
        return {
            "content": [{"type": "text", "text": json.dumps(safe, ensure_ascii=False)}],
            "structuredContent": safe,
            "isError": False,
        }

    @staticmethod
    def _error_result(message: str) -> dict[str, Any]:
        payload = {"error": message}
        return {
            "content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=False)}],
            "structuredContent": payload,
            "isError": True,
        }

    async def _tool_list_tier1_tasks(self, args: ListTier1TasksArgs) -> dict[str, Any]:
        thresholds = await AgentConfigService(
            self._session, settings=self._settings, user_id=self._user_id
        ).get_thresholds()
        planning = PlanningService(
            self._session, user_id=self._user_id, timezone=self._settings.timezone
        )
        ws = await planning.get_two_tier_workspace(
            datetime.now(UTC),
            overload_threshold=thresholds.overload_threshold,
            stale_days=thresholds.stale_days_threshold,
        )
        await self._session.commit()

        result: dict[str, Any] = {
            "tier1": [asdict(item) for item in ws.tier1],
            "tier1_overflow_count": ws.tier1_overflow_count,
            "open_total": ws.open_total,
            "completed_today": ws.completed_today,
            "tier2_counts": {area: ws.tier2[area].count for area in LIFE_AREAS},
        }
        if args.include_alerts:
            result["alerts"] = {
                "overload_days": [asdict(day) for day in ws.overload_days],
                "stale_tasks": [asdict(item) for item in ws.stale_tasks],
            }
        return result

    async def _tool_search_context(self, args: SearchContextArgs) -> dict[str, Any]:
        telemetry = TelemetryService(
            self._session, user_id=self._user_id, timezone=self._settings.timezone
        )
        runtime_cfg = await AgentConfigService(
            self._session, settings=self._settings, user_id=self._user_id
        ).build_runtime_llm_config()
        llm_router = LLMRouter.from_runtime_config(runtime_cfg, recorder=telemetry)
        memory = MemoryService(self._session, llm_router, user_id=self._user_id)
        fetch_k = min(50, args.limit * 4) if args.life_area else args.limit
        hits = await memory.hybrid_search(args.query, top_k=fetch_k, recorder=telemetry)
        await self._session.commit()

        filtered = [h for h in hits if args.life_area is None or h.life_area == args.life_area][: args.limit]
        return {
            "query": args.query,
            "count": len(filtered),
            "items": [
                {
                    "id": str(h.item_id),
                    "title": h.title,
                    "content": h.content,
                    "source_url": h.source_url,
                    "life_area": h.life_area,
                    "score": h.score,
                    "matched_by": list(h.matched_by),
                }
                for h in filtered
            ],
        }

    async def _tool_get_task_detail(self, args: GetTaskDetailArgs) -> dict[str, Any]:
        detail = await get_planning_task_detail(
            task_id=args.task_id,
            session=self._session,
            settings=self._settings,
        )
        return detail.model_dump(mode="json")

    async def _tool_propose_task_update(self, args: ProposeTaskUpdateArgs) -> dict[str, Any]:
        task = await get_planning_task_detail(
            task_id=args.target_task_id,
            session=self._session,
            settings=self._settings,
        )
        if args.action_type == "reschedule_task" and args.due_at is None:
            raise ValueError("reschedule_task requires 'due_at'.")
        if args.action_type == "update_task" and all(
            v is None for v in (args.title, args.due_at, args.status, args.life_area)
        ):
            raise ValueError("update_task requires at least one field (title, due_at, status, life_area).")

        proposed_payload: dict[str, Any] = {"source": "mcp"}
        if args.title is not None:
            proposed_payload["title"] = args.title
        if args.due_at is not None:
            proposed_payload["due_at"] = args.due_at.isoformat()
        if args.status is not None:
            proposed_payload["status"] = args.status
        if args.life_area is not None:
            proposed_payload["life_area"] = args.life_area
        if args.reason is not None:
            proposed_payload["reason"] = args.reason

        summary_text = _build_proposal_summary(args, task.title)
        approval_svc = ApprovalService(
            self._session, settings=self._settings, user_id=self._user_id
        )
        approval, created = await approval_svc.create_or_get_pending_for_thread(
            thread_id=f"mcp-{uuid.uuid4()}",
            action_type=args.action_type,
            target_task_id=args.target_task_id,
            proposed_payload=proposed_payload,
            summary_text=summary_text,
        )
        await self._session.commit()

        if created and _mcp_approval_notifier is not None:
            try:
                await _mcp_approval_notifier(approval)
            except Exception:
                logger.exception("MCP approval notifier failed for %s", approval.id)

        return {
            "status": "pending_approval",
            "approval_id": str(approval.id),
            "action_type": approval.action_type,
            "target_task_id": str(args.target_task_id),
            "summary_text": approval.summary_text,
            "expires_at": approval.expires_at.isoformat(),
        }

    async def _tool_report_agent_progress(self, args: ReportAgentProgressArgs) -> dict[str, Any]:
        payload = args.model_dump(exclude_none=True)
        payload["user_id"] = str(self._user_id)
        reporter = _progress_reporter
        if reporter is None:
            return {
                "accepted": True,
                "mode": "standby_unwired",
                "session_key": args.session_key,
                "status": args.status,
            }
        outcome = reporter(payload)
        if inspect.isawaitable(outcome):
            outcome = await outcome
        return {
            "accepted": True,
            "mode": "wired",
            "result": outcome if isinstance(outcome, dict) else {"value": outcome},
        }
