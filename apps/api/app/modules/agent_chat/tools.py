"""INV-5-clean workspace toolset exposed to Liod LangGraph agent (9 auto + 1 HITL-only)."""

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
from app.modules.agent_chat import repository as agent_chat_repo
from app.modules.agent_chat.guardrails import TOOL_POLICIES, validate_tool_call
from app.modules.agent_chat.schemas import (
    BulkCaptureInboxArgs,
    CreateTaskArgs,
    GetDailyDigestArgs,
    ListTasksArgs,
    ProposeTaskMutationArgs,
    ReadRecentTelegramMessagesArgs,
    SaveNoteArgs,
    SearchKnowledgeArgs,
    SendTelegramNoteArgs,
    UpdateTaskStatusOrPriorityArgs,
)
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.approvals.service import ApprovalService
from app.modules.digest.service import DigestService
from app.modules.inbox.guardrail import resolve_vietnamese_due_date
from app.modules.inbox.service import InboxService
from app.modules.memory.schemas import validate_http_url
from app.modules.memory.service import MemoryService
from app.modules.planning.router import (
    create_task as create_planning_task,
    list_tasks as list_planning_tasks,
    update_task as update_planning_task,
)
from app.modules.planning.schemas import TaskCreateRequest, TaskSummarySchema, TaskUpdateRequest
from app.modules.planning.service import PlanningService
from app.modules.watchdog.service import WatchdogService

logger = logging.getLogger(__name__)

AgentChatApprovalNotifier = Callable[[PendingApprovalSchema], Awaitable[None]]
TelegramNoteSender = Callable[[str], Awaitable[bool | None]]
_approval_notifier: AgentChatApprovalNotifier | None = None
_telegram_note_sender: TelegramNoteSender | None = None


def set_approval_notifier(notifier: AgentChatApprovalNotifier | None) -> None:
    """Bind optional async HITL notification callback invoked on `propose_task_mutation`."""
    global _approval_notifier
    _approval_notifier = notifier


def set_telegram_note_sender(sender: TelegramNoteSender | None) -> None:
    """Bind optional async Telegram relay callback used on demand by `send_telegram_note`."""
    global _telegram_note_sender
    _telegram_note_sender = sender


def describe_tools_for_prompt() -> str:
    """Concise structured catalog of Liod's 12 workspace tools for docs & reference."""
    lines = [
        "- get_workspace_overview() [auto]: Xem Tier 1 (tối đa 3 việc), số việc mở, hoàn thành hôm nay, dồn hạn, việc bỏ quên và số đề xuất HITL đang chờ.",
        "- list_tasks(life_area?, status?, search?) [auto]: Liệt kê công việc còn hiệu lực có lọc theo mảng ('work'|'study'|'personal_project'|'life'), trạng thái ('open'|'in_progress'|'done'|'archived') hoặc từ khóa.",
        "- search_knowledge(query, top_k=5) [auto]: Tìm kiếm Hybrid RAG trên ghi chú và tài liệu PDF/MD/TXT đã lưu trong Kho ngữ cảnh.",
        "- get_daily_digest(limit=5) [auto]: Đọc các bản tin công nghệ AI đã kiểm chứng mới nhất từ Bảng tin.",
        "- get_agent_sessions() [auto]: Xem trạng thái các phiên agent lập trình (Antigravity, Codex, Claude) qua Watchdog.",
        "- create_task(title, life_area='work', due_at?, is_important=false, tier1_pinned=false, description?) [auto]: Tạo nhanh 1 công việc mới vào bảng việc (hỗ trợ cả ISO hoặc cụm ngày tiếng Việt).",
        "- bulk_capture_inbox(raw_text) [auto]: Chạy ống thu thập Zero-Drop Inbox để tách đồng thời danh sách nhiều đầu việc (tự kế thừa ngày từ dòng tiêu đề), liên kết tham khảo và ngữ cảnh.",
        "- update_task_status_or_priority(target_task_id_or_title, status?, tier1_pinned?, is_important?) [auto]: Cập nhật nhanh trạng thái ('open'|'in_progress'|'done') hoặc ghim/gắn cờ quan trọng cho MỘT đầu việc khớp rõ ràng.",
        "- save_note(title, content, source_url?, life_area='personal_project') [auto]: Lưu ghi chú/ngữ cảnh mới kèm embedding vào Kho ngữ cảnh.",
        "- read_recent_telegram_messages(limit=5) [auto]: Đọc 1..10 tin nhắn gần nhất trong luồng Telegram riêng khi người dùng hỏi về tin nhắn bên Telegram.",
        "- send_telegram_note(message) [auto]: Gửi một ghi chú ngắn sang Telegram cá nhân theo yêu cầu trực tiếp của người dùng.",
        "- propose_task_mutation(action_type, target_task_id_or_title, title?, due_at?, status?, reason?) [ask HITL]: Tạo đề xuất sửa tiêu đề, đổi hạn hoặc xóa công việc hiện có để người dùng duyệt HITL ('update_task'|'reschedule_task'|'delete_task').",
    ]
    return "\n".join(lines)


def _parse_due_at(raw: str | None, tz_name: str) -> datetime | None:
    cleaned = (raw or "").strip()
    if not cleaned:
        return None
    normalized = cleaned.replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=ZoneInfo(tz_name))
        return dt.astimezone(UTC)
    except ValueError:
        resolved, _amb = resolve_vietnamese_due_date(
            cleaned, None, cleaned, datetime.now(UTC), tz_name
        )
        if resolved is not None:
            return resolved
        raise ValueError(f"Không hiểu định dạng thời gian '{raw}'.") from None


def _resolve_target_task(
    tasks: list[TaskSummarySchema], query: str, *, prefer_open: bool = False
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
    if len(exact) > 1 and prefer_open:
        open_exact = [t for t in exact if t.status != "done"]
        if len(open_exact) == 1:
            return open_exact[0]

    folded = normalize_text(target)
    norm_exact = [t for t in tasks if normalize_text(t.title.strip()) == folded]
    if len(norm_exact) == 1:
        return norm_exact[0]
    if len(norm_exact) > 1 and prefer_open:
        open_norm = [t for t in norm_exact if t.status != "done"]
        if len(open_norm) == 1:
            return open_norm[0]

    partial = [t for t in tasks if folded and folded in normalize_text(t.title)]
    if prefer_open and len(partial) > 1:
        open_partial = [t for t in partial if t.status != "done"]
        if len(open_partial) == 1:
            return open_partial[0]
    if len(partial) == 1:
        return partial[0]
    if len(partial) > 1:
        candidates = ", ".join(f"'{t.title}' ({t.id})" for t in partial[:3])
        raise ValueError(
            f"Có nhiều công việc khớp '{target}': {candidates}. Hãy nêu rõ tiêu đề hoặc ID."
        )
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
            board_mutated = False
            approval_ids: list[str] = []
            tasks_created = 0
            context_items_created = 0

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
                board_mutated = True
                tasks_created = 1
            elif tool_name == "bulk_capture_inbox":
                assert isinstance(args, BulkCaptureInboxArgs)
                payload = await self._bulk_capture_inbox(args)
                tasks_created = int(payload.get("tasks_created") or 0)
                context_items_created = int(payload.get("context_items_created") or 0)
                board_mutated = (tasks_created + context_items_created) > 0
                approval_ids = list(payload.get("pending_approval_ids") or [])
            elif tool_name == "update_task_status_or_priority":
                assert isinstance(args, UpdateTaskStatusOrPriorityArgs)
                payload = await self._update_task_status_or_priority(args)
                board_mutated = True
            elif tool_name == "save_note":
                assert isinstance(args, SaveNoteArgs)
                payload = await self._save_note(args)
                context_items_created = 1
            elif tool_name == "read_recent_telegram_messages":
                assert isinstance(args, ReadRecentTelegramMessagesArgs)
                payload = await self._read_recent_telegram_messages(args)
            elif tool_name == "send_telegram_note":
                assert isinstance(args, SendTelegramNoteArgs)
                payload = await self._send_telegram_note(args)
            elif tool_name == "propose_task_mutation":
                assert isinstance(args, ProposeTaskMutationArgs)
                payload = await self._propose_task_mutation(args)
                if payload.get("approval_id"):
                    approval_ids = [str(payload["approval_id"])]
            else:
                raise ValueError(f"Unsupported tool: {tool_name}")

            return {
                "ok": True,
                "policy": TOOL_POLICIES.get(tool_name, policy),
                "data": payload,
                "board_mutated": board_mutated,
                "approval_ids": approval_ids,
                "tasks_created": tasks_created,
                "context_items_created": context_items_created,
            }
        except (ValueError, LLMRouterError) as exc:
            return {
                "ok": False,
                "policy": TOOL_POLICIES.get(tool_name, "ask"),
                "error": str(exc),
                "board_mutated": False,
                "approval_ids": [],
                "tasks_created": 0,
                "context_items_created": 0,
            }
        except Exception as exc:
            logger.exception("Liod tool '%s' execution failed cleanly.", tool_name)
            return {
                "ok": False,
                "policy": TOOL_POLICIES.get(tool_name, "ask"),
                "error": f"Không thể thực thi {tool_name} ({type(exc).__name__}).",
                "board_mutated": False,
                "approval_ids": [],
                "tasks_created": 0,
                "context_items_created": 0,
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
                    "tier1_pinned": t.tier1_pinned_at is not None,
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
        due_dt = _parse_due_at(args.due_at, self._settings.timezone)
        created = await create_planning_task(
            TaskCreateRequest(
                title=args.title,
                life_area=args.life_area,
                due_at=due_dt,
                is_important=args.is_important,
                tier1_pinned=args.tier1_pinned,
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
            "tier1_pinned": created.tier1_pinned_at is not None,
        }

    async def _bulk_capture_inbox(self, args: BulkCaptureInboxArgs) -> dict[str, Any]:
        inbox_svc = InboxService(
            settings=self._settings,
            router=self._router,
            approval_notifier=_approval_notifier,
        )
        cap = await inbox_svc.capture(
            text=args.raw_text,
            source_channel="web",
            user_id=self._user_id,
        )
        raw_uuid = cap.raw_id
        created_titles: list[dict[str, Any]] = []
        if cap.tasks_created > 0:
            all_tasks = await list_planning_tasks(
                status_filter=None,
                life_area=None,
                session=self._session,
                settings=self._settings,
            )
            matched = [t for t in all_tasks if t.raw_inbox_id == raw_uuid]
            created_titles = [
                {
                    "id": str(t.id),
                    "title": t.title,
                    "life_area": t.life_area,
                    "due_at": t.due_at.isoformat() if t.due_at else None,
                }
                for t in matched
            ]
        return {
            "raw_id": str(cap.raw_id),
            "processing_status": cap.processing_status,
            "summary_message": cap.summary_message,
            "tasks_created": cap.tasks_created,
            "context_items_created": cap.context_items_created,
            "created_tasks": created_titles,
            "pending_approval_ids": [str(aid) for aid in cap.pending_approval_ids],
        }

    async def _update_task_status_or_priority(
        self, args: UpdateTaskStatusOrPriorityArgs
    ) -> dict[str, Any]:
        tasks = await list_planning_tasks(
            status_filter=None,
            life_area=None,
            session=self._session,
            settings=self._settings,
        )
        target = _resolve_target_task(
            tasks,
            args.target_task_id_or_title,
            prefer_open=(args.status in ("done", "in_progress") or args.tier1_pinned is True),
        )
        patch = TaskUpdateRequest(
            status=args.status,
            tier1_pinned=args.tier1_pinned,
            is_important=args.is_important,
        )
        updated = await update_planning_task(
            target.id,
            patch,
            session=self._session,
            settings=self._settings,
        )
        return {
            "task_id": str(updated.id),
            "title": updated.title,
            "status": updated.status,
            "tier1_pinned": updated.tier1_pinned_at is not None,
            "is_important": updated.is_important,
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

    async def _read_recent_telegram_messages(
        self, args: ReadRecentTelegramMessagesArgs
    ) -> dict[str, Any]:
        rows = await agent_chat_repo.list_messages(
            self._session,
            user_id=self._user_id,
            thread_id="telegram",
            limit=args.limit,
        )
        return {
            "thread_id": "telegram",
            "count": len(rows),
            "messages": [
                {
                    "role": r.role,
                    "content": r.content,
                    "created_at": r.created_at.isoformat(),
                }
                for r in rows
            ],
        }

    async def _send_telegram_note(self, args: SendTelegramNoteArgs) -> dict[str, Any]:
        if _telegram_note_sender is None:
            return {
                "sent": False,
                "message": "Bot Telegram chưa bật hoặc chưa được cấu hình trong Cài đặt AI.",
            }
        res = _telegram_note_sender(args.message)
        sent = (await res) if inspect.isawaitable(res) else res
        if sent is False:
            return {
                "sent": False,
                "message": "Bot Telegram chưa bật hoặc chưa ghép cặp chat_id Telegram.",
            }
        return {
            "sent": True,
            "message": "Đã gửi ghi chú sang Telegram của bạn.",
            "preview": args.message[:140],
        }

    async def _propose_task_mutation(self, args: ProposeTaskMutationArgs) -> dict[str, Any]:
        tasks = await list_planning_tasks(
            status_filter=None,
            life_area=None,
            session=self._session,
            settings=self._settings,
        )
        target = _resolve_target_task(tasks, args.target_task_id_or_title)

        due_dt = _parse_due_at(args.due_at, self._settings.timezone) if args.due_at else None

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
    if tool_name == "bulk_capture_inbox":
        return (
            f"Đã thu thập {data.get('tasks_created', 0)} việc, "
            f"{data.get('context_items_created', 0)} ngữ cảnh"
        )
    if tool_name == "update_task_status_or_priority":
        return (
            f"Đã cập nhật '{data.get('title', '')}': status={data.get('status')}, "
            f"pin={data.get('tier1_pinned')}"
        )
    if tool_name == "save_note":
        return f"Đã lưu ghi chú: {data.get('title', '')}"
    if tool_name == "read_recent_telegram_messages":
        return f"Đọc {data.get('count', 0)} tin nhắn gần nhất từ Telegram"
    if tool_name == "send_telegram_note":
        return "Đã gửi ghi chú qua Telegram" if data.get("sent") else str(data.get("message", "Telegram chưa bật"))
    if tool_name == "propose_task_mutation":
        return f"Tạo đề xuất HITL: {data.get('summary_text', '')}"
    return json.dumps(data, ensure_ascii=False)[:140]
