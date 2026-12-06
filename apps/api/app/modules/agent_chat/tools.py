"""INV-5-clean workspace toolset exposed to Liod LangGraph agent (7 auto + 1 HITL-only)."""

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
import inspect
import json
import logging
from typing import Any
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import LLMRouter, LLMRouterError, normalize_text
from app.modules.agent_chat.guardrails import TOOL_POLICIES, validate_tool_call
from app.modules.agent_chat.schemas import (
    CreateTaskArgs,
    GetDailyDigestArgs,
    ListTasksArgs,
    ProposeTaskMutationArgs,
    SaveNoteArgs,
    SearchKnowledgeArgs,
)
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.approvals.service import ApprovalService
from app.modules.digest.service import DigestService
from app.modules.memory.schemas import validate_http_url
from app.modules.memory.service import MemoryService
from app.modules.planning.router import (
    create_task as create_planning_task,
    list_tasks as list_planning_tasks,
)
from app.modules.planning.schemas import TaskCreateRequest, TaskSummarySchema
from app.modules.planning.service import PlanningService
from app.modules.watchdog.service import WatchdogService

logger = logging.getLogger(__name__)

AgentChatApprovalNotifier = Callable[[PendingApprovalSchema], Awaitable[None]]
_approval_notifier: AgentChatApprovalNotifier | None = None


def set_approval_notifier(notifier: AgentChatApprovalNotifier | None) -> None:
    """Bind optional async HITL notification callback invoked on `propose_task_mutation`."""
    global _approval_notifier
    _approval_notifier = notifier


def describe_tools_for_prompt() -> str:
    """Concise structured catalog of Liod's 8 workspace tools for `liod_agent.yaml`."""
    lines = [
        "- get_workspace_overview() [auto]: Xem Tier 1 (tối đa 3 việc), số việc mở, hoàn thành hôm nay, dồn hạn, việc bỏ quên và số đề xuất HITL đang chờ.",
        "- list_tasks(life_area?, status?, search?) [auto]: Liệt kê công việc có lọc theo mảng ('work'|'study'|'personal_project'|'life'), trạng thái ('open'|'in_progress'|'done'|'archived') hoặc từ khóa.",
        "- search_knowledge(query, top_k=5) [auto]: Tìm kiếm Hybrid RAG trên ghi chú và tài liệu PDF/MD/TXT đã lưu trong Kho ngữ cảnh.",
        "- get_daily_digest(limit=5) [auto]: Đọc các bản tin công nghệ AI đã kiểm chứng mới nhất từ Bảng tin.",
        "- get_agent_sessions() [auto]: Xem trạng thái các phiên agent lập trình (Antigravity, Codex, Claude) qua Watchdog.",
        "- create_task(title, life_area='work', due_at?, is_important=false, description?) [auto]: Tạo nhanh công việc mới vào bảng việc.",
        "- save_note(title, content, source_url?, life_area='personal_project') [auto]: Lưu ghi chú/ngữ cảnh mới kèm embedding vào Kho ngữ cảnh.",
        "- propose_task_mutation(action_type, target_task_id_or_title, title?, due_at?, status?, reason?) [ask HITL]: Tạo đề xuất sửa/dời hạn/xóa công việc hiện có để người dùng duyệt HITL (action_type in 'update_task'|'reschedule_task'|'delete_task').",
    ]
    return "\n".join(lines)


def _parse_optional_datetime(raw: str | None, tz_name: str) -> datetime | None:
    cleaned = (raw or "").strip()
    if not cleaned:
        return None
    normalized = cleaned.replace("Z", "+00:00")
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZoneInfo(tz_name))
    return dt.astimezone(UTC)


def _resolve_target_task(
    tasks: list[TaskSummarySchema], query: str
) -> TaskSummarySchema:
    target = query.strip()
    try:
        uid = uuid.UUID(target)
        for item in tasks:
            if item.id == uid:
                return item
    except ValueError:
        pass

    lowered = target.lower()
    exact = [t for t in tasks if t.title.strip().lower() == lowered]
    if len(exact) == 1:
        return exact[0]

    folded = normalize_text(target)
    norm_exact = [t for t in tasks if normalize_text(t.title.strip()) == folded]
    if len(norm_exact) == 1:
        return norm_exact[0]

    partial = [t for t in tasks if folded and folded in normalize_text(t.title)]
    if len(partial) == 1:
        return partial[0]
    if len(partial) > 1:
        candidates = ", ".join(f"'{t.title}' ({t.id})" for t in partial[:3])
        raise ValueError(f"Có nhiều công việc khớp '{target}': {candidates}. Hãy nêu rõ tiêu đề hoặc ID.")
    raise ValueError(f"Không tìm thấy công việc nào khớp '{target}'.")


def _build_proposal_summary(args: ProposeTaskMutationArgs, task_title: str) -> str:
    if args.action_type == "delete_task":
        base = f"Liod đề xuất xóa công việc '{task_title}'"
    elif args.action_type == "reschedule_task" and args.due_at:
        base = f"Liod đề xuất dời hạn '{task_title}' sang {args.due_at}"
    else:
        parts: list[str] = []
        if args.title:
            parts.append(f"tên='{args.title}'")
        if args.status:
            parts.append(f"trạng thái='{args.status}'")
        if args.due_at:
            parts.append(f"hạn={args.due_at}")
        base = f"Liod đề xuất cập nhật '{task_title}' ({', '.join(parts)})"
    return f"{base} — Lý do: {args.reason}" if args.reason else base


class LiodToolset:
    """Executes validated workspace tools strictly through public service/router APIs."""

    def __init__(
        self,
        session: AsyncSession,
        router: LLMRouter,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
    ) -> None:
        base = settings or get_settings()
        self._session = session
        self._router = router
        self._user_id = user_id or base.corbenix_default_user_id
        self._settings = (
            base
            if base.corbenix_default_user_id == self._user_id
            else base.model_copy(update={"corbenix_default_user_id": self._user_id})
        )

    async def execute(
        self, tool_name: str, raw_arguments: dict[str, Any] | None
    ) -> dict[str, Any]:
        """Validate arguments & execute one Liod tool, never raising raw SQL/secret internals."""
        try:
            args, policy = validate_tool_call(tool_name, raw_arguments or {})
            if tool_name == "get_workspace_overview":
                payload = await self._get_workspace_overview()
            elif tool_name == "list_tasks":
                assert isinstance(args, ListTasksArgs)
                payload = await self._list_tasks(args)
            elif tool_name == "search_knowledge":
                assert isinstance(args, SearchKnowledgeArgs)
                payload = await self._search_knowledge(args)
            elif tool_name == "get_daily_digest":
                assert isinstance(args, GetDailyDigestArgs)
                payload = await self._get_daily_digest(args)
            elif tool_name == "get_agent_sessions":
                payload = await self._get_agent_sessions()
            elif tool_name == "create_task":
                assert isinstance(args, CreateTaskArgs)
                payload = await self._create_task(args)
            elif tool_name == "save_note":
                assert isinstance(args, SaveNoteArgs)
                payload = await self._save_note(args)
            elif tool_name == "propose_task_mutation":
                assert isinstance(args, ProposeTaskMutationArgs)
                payload = await self._propose_task_mutation(args)
            else:
                raise ValueError(f"Unsupported tool: {tool_name}")

            return {
                "ok": True,
                "policy": TOOL_POLICIES.get(tool_name, policy),
                "data": payload,
                "board_mutated": tool_name == "create_task",
                "approval_id": payload.get("approval_id") if tool_name == "propose_task_mutation" else None,
            }
        except (ValueError, LLMRouterError) as exc:
            return {
                "ok": False,
                "policy": TOOL_POLICIES.get(tool_name, "ask"),
                "error": str(exc),
                "board_mutated": False,
                "approval_id": None,
            }
        except Exception as exc:
            logger.exception("Liod tool '%s' execution failed cleanly.", tool_name)
            return {
                "ok": False,
                "policy": TOOL_POLICIES.get(tool_name, "ask"),
                "error": f"Không thể thực thi {tool_name} ({type(exc).__name__}).",
                "board_mutated": False,
                "approval_id": None,
            }

    async def _get_workspace_overview(self) -> dict[str, Any]:
        planning = PlanningService(
            self._session, user_id=self._user_id, timezone=self._settings.timezone
        )
        ws = await planning.get_two_tier_workspace()
        approvals = await ApprovalService(
            self._session, settings=self._settings, user_id=self._user_id
        ).list_active_approvals()
        return {
            "open_total": ws.open_total,
            "completed_today": ws.completed_today,
            "tier1_overflow_count": ws.tier1_overflow_count,
            "tier1": [
                {
                    "id": str(t.id),
                    "title": t.title,
                    "life_area": t.life_area,
                    "due_at": t.due_at.isoformat() if t.due_at else None,
                    "first_step": t.first_step,
                    "is_overdue": t.is_overdue,
                    "is_urgent": t.is_urgent,
                }
                for t in ws.tier1
            ],
            "overload_days": [{"date": str(d.date), "count": d.count} for d in ws.overload_days],
            "stale_tasks_count": len(ws.stale_tasks),
            "pending_approvals_count": len(approvals),
            "pending_approvals": [
                {"id": str(a.id), "action_type": a.action_type, "summary_text": a.summary_text}
                for a in approvals[:5]
            ],
        }

    async def _list_tasks(self, args: ListTasksArgs) -> dict[str, Any]:
        items = await list_planning_tasks(
            status_filter=args.status,
            life_area=args.life_area,
            session=self._session,
            settings=self._settings,
        )
        if args.search:
            needle = normalize_text(args.search)
            items = [
                t
                for t in items
                if needle in normalize_text(t.title)
                or needle in normalize_text(t.description or "")
            ]
        return {
            "total": len(items),
            "tasks": [
                {
                    "id": str(t.id),
                    "title": t.title,
                    "life_area": t.life_area,
                    "status": t.status,
                    "due_at": t.due_at.isoformat() if t.due_at else None,
                    "is_important": t.is_important,
                }
                for t in items[:15]
            ],
        }

    async def _search_knowledge(self, args: SearchKnowledgeArgs) -> dict[str, Any]:
        mem = MemoryService(self._session, self._router, user_id=self._user_id)
        hits = await mem.hybrid_search(args.query, top_k=args.top_k)
        return {
            "query": args.query,
            "count": len(hits),
            "items": [
                {
                    "id": str(h.item_id),
                    "title": h.title,
                    "excerpt": (h.content or "")[:400],
                    "source_url": h.source_url,
                    "life_area": h.life_area,
                    "matched_by": list(h.matched_by),
                    "score": round(h.score, 4),
                }
                for h in hits
            ],
        }

    async def _get_daily_digest(self, args: GetDailyDigestArgs) -> dict[str, Any]:
        digest = await DigestService(
            self._session, settings=self._settings, user_id=self._user_id
        ).get_feed()
        sliced = digest.items[: args.limit]
        return {
            "selected_date": digest.selected_date,
            "saved_count": digest.saved_count,
            "count": len(sliced),
            "items": [
                {
                    "id": str(i.id),
                    "title": i.title,
                    "summary": i.summary,
                    "category": i.category,
                    "source_name": i.source_name,
                    "source_url": i.source_url,
                    "published_date": i.published_date.isoformat(),
                    "is_saved": i.is_saved,
                }
                for i in sliced
            ],
        }

    async def _get_agent_sessions(self) -> dict[str, Any]:
        state = await WatchdogService(self._session, user_id=self._user_id).get_state()
        return {
            "mode": state.mode,
            "count": len(state.sessions),
            "sessions": [
                {
                    "tool_name": s.tool_name,
                    "project_name": s.project_name,
                    "status": s.status,
                    "summary": s.summary,
                    "last_heartbeat_at": s.last_heartbeat_at.isoformat(),
                }
                for s in state.sessions[:10]
            ],
        }

    async def _create_task(self, args: CreateTaskArgs) -> dict[str, Any]:
        try:
            due_dt = _parse_optional_datetime(args.due_at, self._settings.timezone)
        except ValueError as exc:
            raise ValueError(f"Định dạng ngày hạn due_at không hợp lệ: {args.due_at}") from exc
        created = await create_planning_task(
            TaskCreateRequest(
                title=args.title,
                life_area=args.life_area,
                due_at=due_dt,
                is_important=args.is_important,
                description=args.description,
            ),
            session=self._session,
            settings=self._settings,
        )
        return {
            "task_id": str(created.id),
            "title": created.title,
            "life_area": created.life_area,
            "status": created.status,
            "due_at": created.due_at.isoformat() if created.due_at else None,
        }

    async def _save_note(self, args: SaveNoteArgs) -> dict[str, Any]:
        clean_url = validate_http_url(args.source_url) if args.source_url else None
        mem = MemoryService(self._session, self._router, user_id=self._user_id)
        item = await mem.add_context_item(
            title=args.title,
            content=args.content,
            source_url=clean_url,
            life_area=args.life_area,
        )
        await self._session.commit()
        return {
            "context_item_id": str(item.id),
            "title": item.title,
            "life_area": item.life_area,
        }

    async def _propose_task_mutation(self, args: ProposeTaskMutationArgs) -> dict[str, Any]:
        tasks = await list_planning_tasks(
            status_filter=None,
            life_area=None,
            session=self._session,
            settings=self._settings,
        )
        target = _resolve_target_task(tasks, args.target_task_id_or_title)

        due_dt: datetime | None = None
        if args.due_at is not None:
            try:
                due_dt = _parse_optional_datetime(args.due_at, self._settings.timezone)
            except ValueError as exc:
                raise ValueError(f"Định dạng ngày hạn due_at không hợp lệ: {args.due_at}") from exc

        if args.action_type == "reschedule_task" and due_dt is None:
            raise ValueError("Thao tác reschedule_task bắt buộc phải có ngày hạn due_at.")
        if args.action_type == "update_task" and all(
            v is None for v in (args.title, due_dt, args.status)
        ):
            raise ValueError("Thao tác update_task cần ít nhất một trường: title, due_at hoặc status.")

        proposed_payload: dict[str, Any] = {"source": "liod_agent"}
        if args.title is not None:
            proposed_payload["title"] = args.title
        if due_dt is not None:
            proposed_payload["due_at"] = due_dt.isoformat()
        if args.status is not None:
            proposed_payload["status"] = args.status
        if args.reason is not None:
            proposed_payload["reason"] = args.reason

        summary_text = _build_proposal_summary(args, target.title)
        approval, created = await ApprovalService(
            self._session, settings=self._settings, user_id=self._user_id
        ).create_or_get_pending_for_thread(
            thread_id=f"liod-{uuid.uuid4()}",
            action_type=args.action_type,
            target_task_id=target.id,
            proposed_payload=proposed_payload,
            summary_text=summary_text,
        )
        await self._session.commit()

        if created and _approval_notifier is not None:
            try:
                res = _approval_notifier(approval)
                if inspect.isawaitable(res):
                    await res
            except Exception:
                logger.exception("Liod approval notifier failed for %s", approval.id)

        return {
            "status": "pending_approval",
            "approval_id": str(approval.id),
            "action_type": approval.action_type,
            "target_task_id": str(target.id),
            "target_title": target.title,
            "summary_text": approval.summary_text,
        }


def format_tool_summary(tool_name: str, result: dict[str, Any]) -> str:
    """Compact human/log summary for UI tool badge display."""
    if not result.get("ok"):
        return str(result.get("error") or "Lỗi công cụ")
    data = result.get("data") or {}
    if tool_name == "get_workspace_overview":
        return f"{data.get('open_total', 0)} việc mở, {data.get('pending_approvals_count', 0)} chờ duyệt"
    if tool_name == "list_tasks":
        return f"Tìm thấy {data.get('total', 0)} công việc"
    if tool_name == "search_knowledge":
        return f"Tìm thấy {data.get('count', 0)} mục tri thức"
    if tool_name == "get_daily_digest":
        return f"{data.get('count', 0)} bài digest"
    if tool_name == "get_agent_sessions":
        return f"{data.get('count', 0)} phiên Watchdog ({data.get('mode', 'standby')})"
    if tool_name == "create_task":
        return f"Đã tạo việc: {data.get('title', '')}"
    if tool_name == "save_note":
        return f"Đã lưu ghi chú: {data.get('title', '')}"
    if tool_name == "propose_task_mutation":
        return f"Tạo đề xuất HITL: {data.get('summary_text', '')}"
    return json.dumps(data, ensure_ascii=False)[:140]
