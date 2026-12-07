"""Stateful multi-turn ReAct LangGraph agent for Liod with 3-tier memory & guardrails."""

from __future__ import annotations

from datetime import datetime
import json
import logging
import re
import time
from typing import Any, TypedDict
import uuid
from zoneinfo import ZoneInfo

from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import (
    LLMOutputError,
    LLMRouter,
    LLMRouterError,
    ProviderConfigError,
    ProviderError,
    StubProvider,
    normalize_text,
)
from app.core.telemetry import LLMCallRecord, TelemetryRecorder, TraceContext, new_trace_id
from app.core.token_budget import BudgetChunk, estimate_tokens, trim_context_chunks
from app.modules.agent_chat import repository
from app.modules.agent_chat.guardrails import (
    MAX_TOOL_ITERATIONS,
    detect_prompt_injection,
    redact_sensitive_output,
)
from app.modules.agent_chat.memory_engine import (
    WORKING_WINDOW_SIZE,
    format_long_term_memories_for_prompt,
    refresh_rolling_summary_if_needed,
    retrieve_long_term_memories,
)
from app.modules.agent_chat.schemas import LiodPlanOutput
from app.modules.agent_chat.tools import (
    LiodToolset,
    format_tool_summary,
)
from app.modules.memory.service import MemoryService

logger = logging.getLogger(__name__)

_HISTORY_TOKEN_BUDGET = 2400
_MEMORY_TOKEN_BUDGET = 1200

_DIRECT_IMPERATIVE_PREFIXES = (
    "doc ",
    "nop ",
    "mua ",
    "lam ",
    "gui ",
    "kiem tra ",
    "on tap ",
    "on thi ",
    "on bai ",
    "deploy ",
    "fix ",
    "chuan bi ",
    "review ",
    "hoc ",
    "nghien cuu ",
    "hoan thien ",
    "cap nhat ",
    "toi uu ",
)


class _CapturingRecorder:
    """Forwards telemetry spans to real recorder while tracking last successful provider/model."""

    def __init__(self, inner: TelemetryRecorder | None) -> None:
        self._inner = inner
        self.last_provider: str | None = None
        self.last_model: str | None = None

    async def record_llm_call(self, record: LLMCallRecord) -> None:
        if record.status == "ok":
            self.last_provider = record.provider
            self.last_model = record.model
        if self._inner is not None:
            await self._inner.record_llm_call(record)


class LiodGraphState(TypedDict, total=False):
    user_message: str
    thread_id: str
    exclude_message_id: str | None
    language: str
    response_style: str
    custom_instructions: str
    trace_id: str
    blocked: bool
    block_reason: str | None
    long_term_user_memory: str
    memory_context: str
    conversation_summary: str
    conversation_history: str
    iteration: int
    pending_tool_name: str | None
    pending_tool_args: dict[str, Any]
    tool_calls: list[dict[str, Any]]
    tool_observations: list[str]
    approval_ids: list[str]
    board_mutated: bool
    approval_created: bool
    tasks_created: int
    context_items_created: int
    final_answer: str
    provider: str | None
    model: str | None


def _extract_quoted_text(text: str) -> str | None:
    match = re.search(r"['\"“”]([^'\"“”]{2,160})['\"“”]", text)
    return match.group(1).strip() if match else None


def _infer_stub_plan(variables: dict[str, Any]) -> str:
    """Deterministic multi-turn StubProvider rule for Liod offline & test flows."""
    obs = str(variables.get("tool_observations", "")).strip()
    msg = str(variables.get("user_message", "")).strip()
    norm = normalize_text(msg)

    if obs and obs != "(chưa gọi công cụ nào)":
        lines = [ln.strip() for ln in obs.splitlines() if ln.strip()]
        joined = "\n".join(lines[-3:])
        return json.dumps(
            {
                "action": "final_answer",
                "answer": f"Mình đã kiểm tra và xử lý trực tiếp trong Corbenix:\n{joined}",
            },
            ensure_ascii=False,
        )

    # 0. On-demand Telegram bridge tools (only when user explicitly mentions Telegram bridge actions)
    if "telegram" in norm:
        if any(
            k in norm
            for k in ("gui ", "nhan qua ", "nhan sang ", "chuyen qua ", "send ", "relay ")
        ):
            quoted = _extract_quoted_text(msg)
            cleaned_note = quoted or re.sub(
                r"^.*?\btelegram\b\s*[:,-]?\s*",
                "",
                msg,
                count=1,
                flags=re.IGNORECASE,
            ).strip()
            return json.dumps(
                {
                    "action": "call_tool",
                    "tool_name": "send_telegram_note",
                    "arguments": {"message": (cleaned_note or msg)[:1500]},
                },
                ensure_ascii=False,
            )
        if any(
            k in norm
            for k in ("xem ", "doc ", "tin nhan", "lich su", "ben telegram", "read ", "recent ")
        ):
            num_m = re.search(r"\b(\d{1,2})\b", norm)
            limit_val = max(1, min(10, int(num_m.group(1)))) if num_m else 5
            return json.dumps(
                {
                    "action": "call_tool",
                    "tool_name": "read_recent_telegram_messages",
                    "arguments": {"limit": limit_val},
                },
                ensure_ascii=False,
            )

    # 1. Instant direct done / in_progress / pin status update (`auto`)
    is_done_cue = any(
        k in norm
        for k in (
            "toi vua xong",
            "minh vua xong",
            "da xong viec",
            "danh dau xong",
            "hoan thanh viec",
            "mark done",
            "xong roi",
        )
    )
    is_in_progress_cue = any(
        k in norm
        for k in (
            "bat dau lam",
            "dang lam viec",
            "chuyen sang dang lam",
            "mark in_progress",
            "in progress",
        )
    )
    is_pin_cue = any(
        k in norm
        for k in (
            "ghim viec",
            "ghim cong viec",
            "uu tien hom nay",
            "bo ghim",
            "unpin ",
        )
    )
    if is_done_cue or is_in_progress_cue or is_pin_cue:
        quoted = _extract_quoted_text(msg)
        cleaned_target = quoted or re.sub(
            r"^(?:hãy|vui lòng|giúp mình|liod|tôi vừa|mình vừa)?\s*"
            r"(?:đã xong|xong|hoàn thành|đánh dấu xong|đánh dấu|bắt đầu làm|đang làm|chuyển sang đang làm|ghim|bỏ ghim|đưa)\s*"
            r"(?:việc|công việc|task)?\s*",
            "",
            msg,
            flags=re.IGNORECASE,
        )
        cleaned_target = re.sub(
            r"\s*(?:rồi nhé|rồi|xong rồi|lên ưu tiên hôm nay|vào ưu tiên hôm nay|sang đang làm|là done|làm xong).*$",
            "",
            cleaned_target,
            flags=re.IGNORECASE,
        ).strip(" '\".,:")
        payload: dict[str, Any] = {
            "target_task_id_or_title": cleaned_target or msg[:120],
        }
        if is_done_cue:
            payload["status"] = "done"
        elif is_in_progress_cue:
            payload["status"] = "in_progress"
        if "bo ghim" in norm or "unpin" in norm:
            payload["tier1_pinned"] = False
        elif is_pin_cue:
            payload["tier1_pinned"] = True
        return json.dumps(
            {
                "action": "call_tool",
                "tool_name": "update_task_status_or_priority",
                "arguments": payload,
            },
            ensure_ascii=False,
        )

    # 2. HITL destructive/reschedule/rename mutations (`ask` ONLY!)
    if any(
        k in norm
        for k in (
            "xoa viec",
            "delete task",
            "doi han",
            "reschedule",
            "chuyen han",
            "cap nhat viec",
            "update task",
            "doi ten viec",
        )
    ):
        target = _extract_quoted_text(msg) or re.sub(
            r"^(?:hãy|vui lòng|giúp mình|liod)?\s*(?:xóa việc|xóa công việc|delete task|dời hạn|chuyển hạn|reschedule|cập nhật việc|đổi tên việc|update task)\s*",
            "",
            msg,
            flags=re.IGNORECASE,
        ).strip()
        if "xoa" in norm or "delete" in norm:
            return json.dumps(
                {
                    "action": "call_tool",
                    "tool_name": "propose_task_mutation",
                    "arguments": {
                        "action_type": "delete_task",
                        "target_task_id_or_title": target or msg[:80],
                        "reason": "Yêu cầu từ người dùng qua trò chuyện Liod",
                    },
                },
                ensure_ascii=False,
            )
        if "doi han" in norm or "reschedule" in norm or "chuyen han" in norm:
            iso_match = re.search(
                r"\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?)?",
                msg,
            )
            due_val = iso_match.group(0) if iso_match else "2026-12-10T17:00:00+07:00"
            clean_target = re.split(
                r"\s+(?:sang|to|vào)\s+", target, maxsplit=1, flags=re.IGNORECASE
            )[0].strip()
            return json.dumps(
                {
                    "action": "call_tool",
                    "tool_name": "propose_task_mutation",
                    "arguments": {
                        "action_type": "reschedule_task",
                        "target_task_id_or_title": clean_target or target or msg[:80],
                        "due_at": due_val,
                        "reason": "Người dùng yêu cầu đổi hạn qua Liod",
                    },
                },
                ensure_ascii=False,
            )
        return json.dumps(
            {
                "action": "call_tool",
                "tool_name": "propose_task_mutation",
                "arguments": {
                    "action_type": "update_task",
                    "target_task_id_or_title": target or msg[:80],
                    "status": "in_progress",
                    "reason": "Yêu cầu cập nhật từ người dùng qua Liod",
                },
            },
            ensure_ascii=False,
        )

    # 3. Bulk multi-task / structured list capture (`bulk_capture_inbox`)
    is_multiline_list = len(msg.splitlines()) >= 2 and any(
        k in norm for k in ("1.", "1)", "task", "viec", "- ", "\n2")
    )
    if is_multiline_list or (
        re.search(r"\bco\s+\d+\s+(?:task|viec|cong viec)\b", norm) is not None
        and not msg.endswith("?")
    ):
        return json.dumps(
            {
                "action": "call_tool",
                "tool_name": "bulk_capture_inbox",
                "arguments": {"raw_text": msg},
            },
            ensure_ascii=False,
        )

    # 4. Single task creation (`create_task`)
    if any(k in norm for k in ("tao viec", "them viec", "create task", "add task")):
        quoted = _extract_quoted_text(msg)
        title = quoted or re.sub(
            r"^(?:hãy|vui lòng|giúp mình|liod)?\s*(?:tạo việc|thêm việc|create task|add task)\s*:?\s*",
            "",
            msg,
            flags=re.IGNORECASE,
        ).strip()
        return json.dumps(
            {
                "action": "call_tool",
                "tool_name": "create_task",
                "arguments": {"title": (title or msg)[:200], "life_area": "work"},
            },
            ensure_ascii=False,
        )

    # 5. Save context note (`save_note`)
    if any(k in norm for k in ("luu ghi chu", "save note")):
        quoted = _extract_quoted_text(msg)
        return json.dumps(
            {
                "action": "call_tool",
                "tool_name": "save_note",
                "arguments": {
                    "title": (quoted or msg)[:80],
                    "content": msg[:1000],
                    "life_area": "personal_project",
                },
            },
            ensure_ascii=False,
        )

    # 6. Digest, Watchdog, Knowledge Search, Workspace Overview
    if any(k in norm for k in ("digest", "ban tin", "tin ai", "tin cong nghe", "ai news")):
        return json.dumps(
            {"action": "call_tool", "tool_name": "get_daily_digest", "arguments": {"limit": 5}},
            ensure_ascii=False,
        )

    if any(k in norm for k in ("watchdog", "codex", "antigravity", "phien agent", "agent session")):
        return json.dumps(
            {"action": "call_tool", "tool_name": "get_agent_sessions", "arguments": {}},
            ensure_ascii=False,
        )

    if any(k in norm for k in ("tim ", "tra cuu", "search", "tai lieu", "kien thuc", "ghi chu", "pdf", "hybrid")):
        return json.dumps(
            {
                "action": "call_tool",
                "tool_name": "search_knowledge",
                "arguments": {"query": msg[:200], "top_k": 5},
            },
            ensure_ascii=False,
        )

    if any(
        k in norm
        for k in (
            "viec gi",
            "nhung viec",
            "the nao",
            "tong quan",
            "overview",
            "tier 1",
            "backlog",
            "cho duyet",
            "approval",
            "bang viec",
            "sap xep",
            "qua tai",
            "don han",
        )
    ):
        return json.dumps(
            {"action": "call_tool", "tool_name": "get_workspace_overview", "arguments": {}},
            ensure_ascii=False,
        )

    # 7. Imperative action sentence (e.g. from Telegram capture "Đọc chương 3 hệ thống phân tán")
    is_question_or_meta = (
        msg.endswith("?")
        or any(
            k in norm
            for k in (
                "xin chao",
                "chao ",
                "hello",
                "hi ",
                "toi thich",
                "minh thich",
                "toi dang lam",
                "nho giup toi",
                "ghi nho",
                "cam on",
                "ban nho",
            )
        )
    )
    if not is_question_or_meta and norm.startswith(_DIRECT_IMPERATIVE_PREFIXES):
        return json.dumps(
            {
                "action": "call_tool",
                "tool_name": "bulk_capture_inbox",
                "arguments": {"raw_text": msg},
            },
            ensure_ascii=False,
        )

    # Conversational / memory-grounded direct response
    ltm = str(variables.get("long_term_user_memory", "")).strip()
    summary = str(variables.get("conversation_summary", "")).strip()
    extra = ""
    if ltm and not ltm.startswith("(chưa có"):
        extra = f"\nMình vẫn ghi nhớ ngữ cảnh của bạn:\n{ltm}"
    elif summary and not summary.startswith("(chưa có"):
        extra = f"\nTóm tắt trao đổi trước:\n{summary[:300]}"
    return json.dumps(
        {
            "action": "final_answer",
            "answer": (
                "Chào bạn, mình là Liod trong Corbenix. Mình có thể thu thập nhiều việc một lúc, "
                "cập nhật trạng thái xong/ưu tiên, tra cứu Kho ngữ cảnh, đọc Bảng tin AI hoặc "
                f"tạo đề xuất chỉnh sửa qua HITL.{extra}"
            ),
        },
        ensure_ascii=False,
    )


def register_liod_stub_rules(stub: StubProvider, *, overwrite: bool = False) -> None:
    """Register deterministic Liod ReAct rules on a StubProvider."""
    if overwrite or "liod_agent" not in stub._rules:
        stub.register_rule("liod_agent", _infer_stub_plan)


class LiodAgentGraph:
    """Real multi-turn ReAct LangGraph agent with 3-tier memory scoped to user & DB session."""

    def __init__(
        self,
        session: AsyncSession,
        router: LLMRouter,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
        recorder: TelemetryRecorder | None = None,
    ) -> None:
        base = settings or get_settings()
        self._session = session
        self._router = router
        self._user_id = user_id or base.corbenix_default_user_id
        self._settings = base
        self._capturing_recorder = _CapturingRecorder(recorder or router.recorder)
        self._toolset = LiodToolset(
            session,
            router,
            settings=base,
            user_id=self._user_id,
        )

        if isinstance(router.llm, StubProvider):
            register_liod_stub_rules(router.llm)
        for backup in router.backups:
            if isinstance(backup, StubProvider):
                register_liod_stub_rules(backup)

        self._compiled = self._build_graph()

    def _build_graph(self):
        builder = StateGraph(LiodGraphState)
        builder.add_node("input_guardrail", self._node_input_guardrail)
        builder.add_node("assemble_memory", self._node_assemble_memory)
        builder.add_node("plan_or_respond", self._node_plan_or_respond)
        builder.add_node("execute_tool", self._node_execute_tool)
        builder.add_node("output_guardrail", self._node_output_guardrail)

        builder.add_edge(START, "input_guardrail")
        builder.add_conditional_edges(
            "input_guardrail",
            lambda s: "blocked" if s.get("blocked") else "ok",
            {"blocked": "output_guardrail", "ok": "assemble_memory"},
        )
        builder.add_edge("assemble_memory", "plan_or_respond")
        builder.add_conditional_edges(
            "plan_or_respond",
            lambda s: (
                "call_tool"
                if s.get("pending_tool_name") and int(s.get("iteration", 0)) < MAX_TOOL_ITERATIONS
                else "finish"
            ),
            {"call_tool": "execute_tool", "finish": "output_guardrail"},
        )
        builder.add_edge("execute_tool", "plan_or_respond")
        builder.add_edge("output_guardrail", END)
        return builder.compile()

    async def _node_input_guardrail(self, state: LiodGraphState) -> dict[str, Any]:
        blocked, reason = detect_prompt_injection(state.get("user_message", ""))
        if blocked:
            return {
                "blocked": True,
                "block_reason": reason,
                "final_answer": (
                    "Mình phải từ chối yêu cầu này vì có dấu hiệu tiêm prompt, "
                    "truy xuất khóa bí mật/system prompt hoặc vượt cổng phê duyệt HITL. "
                    "Hãy nhắn lại nhu cầu công việc bình thường để mình hỗ trợ an toàn."
                ),
            }
        return {"blocked": False, "block_reason": None}

    async def _node_assemble_memory(self, state: LiodGraphState) -> dict[str, Any]:
        thread_id = state.get("thread_id", "default")
        exclude_id = state.get("exclude_message_id")
        user_msg = state.get("user_message", "")

        # Tier 1: Rolling summary compression of older turns + bounded working window
        summary_text = ""
        try:
            summary_text = await refresh_rolling_summary_if_needed(
                self._session,
                user_id=self._user_id,
                thread_id=thread_id,
                router=self._router,
                recorder=self._capturing_recorder,
            )
        except Exception:
            logger.debug("Rolling summary refresh skipped gracefully.", exc_info=True)
        conversation_summary = (
            summary_text.strip() if summary_text.strip() else "(chưa có tóm tắt hội thoại cũ)"
        )

        rows = await repository.list_messages(
            self._session,
            user_id=self._user_id,
            thread_id=thread_id,
            limit=WORKING_WINDOW_SIZE + 2,
        )
        history_lines: list[str] = []
        used_hist_tokens = 0
        kept_turns = 0
        for row in reversed(rows):
            if exclude_id and str(row.id) == exclude_id:
                continue
            if kept_turns >= WORKING_WINDOW_SIZE:
                break
            speaker = "Người dùng" if row.role == "user" else "Liod"
            line = f"{speaker}: {row.content.strip()}"
            t_cost = estimate_tokens(line)
            if used_hist_tokens + t_cost > _HISTORY_TOKEN_BUDGET and history_lines:
                break
            history_lines.append(line)
            used_hist_tokens += t_cost
            kept_turns += 1
        history_lines.reverse()
        conversation_history = (
            "\n".join(history_lines) if history_lines else "(chưa có lịch sử trước đó)"
        )

        # Tier 2: Long-term cross-channel UserMemory retrieval
        long_term_user_memory = "(chưa có trí nhớ dài hạn nào được lưu)"
        try:
            ltm_rows = await retrieve_long_term_memories(
                self._session,
                self._router,
                user_id=self._user_id,
                query=user_msg,
                top_k=6,
            )
            long_term_user_memory = format_long_term_memories_for_prompt(ltm_rows)
        except Exception:
            logger.debug("Long-term user memory retrieval skipped gracefully.", exc_info=True)

        # Tier 3: Workspace Hybrid RAG across saved notes & uploaded documents
        memory_context = "(không tìm thấy tài liệu/ghi chú liên quan)"
        try:
            mem_service = MemoryService(self._session, self._router, user_id=self._user_id)
            hits = await mem_service.hybrid_search(user_msg, top_k=6)
            if hits:
                chunks = [
                    BudgetChunk(
                        item_id=str(h.item_id),
                        title=h.title,
                        content=h.content or "",
                        score=h.score,
                    )
                    for h in hits
                ]
                trimmed = trim_context_chunks(chunks, max_tokens=_MEMORY_TOKEN_BUDGET)
                if trimmed.selected_chunks:
                    memory_context = "\n\n".join(
                        f"- [{c.title}]: {c.content}" for c in trimmed.selected_chunks
                    )
        except Exception:
            logger.debug("Semantic memory assembly skipped gracefully.", exc_info=True)

        return {
            "conversation_summary": conversation_summary,
            "conversation_history": conversation_history,
            "long_term_user_memory": long_term_user_memory,
            "memory_context": memory_context,
        }

    async def _node_plan_or_respond(self, state: LiodGraphState) -> dict[str, Any]:
        iteration = int(state.get("iteration", 0))
        obs_list = list(state.get("tool_observations") or [])
        obs_text = "\n".join(obs_list) if obs_list else "(chưa gọi công cụ nào)"

        if iteration >= MAX_TOOL_ITERATIONS:
            return {
                "pending_tool_name": None,
                "pending_tool_args": {},
                "final_answer": state.get("final_answer")
                or (
                    "Mình đã đạt giới hạn tối đa 4 lượt gọi công cụ cho một câu hỏi. "
                    f"Kết quả thu thập được:\n{obs_text}"
                ),
            }

        variables = {
            "current_time_vn": datetime.now(ZoneInfo(self._settings.timezone)).strftime(
                "%Y-%m-%d %H:%M VN"
            ),
            "language": state.get("language", "vi"),
            "response_style": state.get("response_style", "concise"),
            "custom_instructions": state.get("custom_instructions") or "(không có)",
            "long_term_user_memory": state.get("long_term_user_memory", "(trống)"),
            "memory_context": state.get("memory_context", "(trống)"),
            "conversation_summary": state.get("conversation_summary", "(trống)"),
            "conversation_history": state.get("conversation_history", "(trống)"),
            "user_message": state.get("user_message", ""),
            "tool_observations": obs_text,
        }

        trace = TraceContext(
            trace_id=state.get("trace_id") or new_trace_id(),
            graph_name="liod_agent",
            node_name=f"plan_step_{iteration}",
        )
        try:
            plan = await self._router.complete_structured(
                "liod_agent",
                variables,
                LiodPlanOutput,
                trace=trace,
                recorder=self._capturing_recorder,
            )
        except (ProviderConfigError, ProviderError, LLMOutputError, LLMRouterError) as exc:
            logger.warning("Liod planner failed cleanly on step %d: %s", iteration, type(exc).__name__)
            fallback_msg = (
                "Hiện không gọi được model AI (tất cả nhà cung cấp chính và dự phòng đều gặp lỗi hoặc thiếu khóa). "
                "Vui lòng kiểm tra mục Cài đặt AI."
            )
            if obs_list:
                fallback_msg = f"{fallback_msg}\n\nDữ liệu đã đọc được từ công cụ:\n{obs_text}"
            return {
                "pending_tool_name": None,
                "pending_tool_args": {},
                "final_answer": fallback_msg,
            }

        if plan.action == "call_tool" and plan.tool_name:
            return {
                "pending_tool_name": plan.tool_name.strip(),
                "pending_tool_args": dict(plan.arguments or {}),
            }

        answer_text = (plan.answer or "").strip() or (
            f"Đã kiểm tra thông tin từ Corbenix:\n{obs_text}"
            if obs_list
            else "Mình đã ghi nhận yêu cầu của bạn."
        )
        return {
            "pending_tool_name": None,
            "pending_tool_args": {},
            "final_answer": answer_text,
        }

    async def _node_execute_tool(self, state: LiodGraphState) -> dict[str, Any]:
        tool_name = str(state.get("pending_tool_name") or "").strip()
        raw_args = dict(state.get("pending_tool_args") or {})
        result = await self._toolset.execute(tool_name, raw_args)

        summary = redact_sensitive_output(format_tool_summary(tool_name, result))
        call_entry = {
            "tool_name": tool_name,
            "arguments": raw_args,
            "summary": summary,
            "status": "ok" if result.get("ok") else "error",
        }

        calls = list(state.get("tool_calls") or [])
        calls.append(call_entry)

        observations = list(state.get("tool_observations") or [])
        if result.get("ok"):
            obs_payload = json.dumps(result.get("data"), ensure_ascii=False)
            observations.append(f"[{tool_name}] OK ({summary}): {obs_payload[:1600]}")
        else:
            observations.append(f"[{tool_name}] ERROR: {result.get('error')}")

        approvals = list(state.get("approval_ids") or [])
        new_approvals = [str(a) for a in (result.get("approval_ids") or []) if a]
        for aid in new_approvals:
            if aid not in approvals:
                approvals.append(aid)

        mutated = bool(state.get("board_mutated")) or bool(result.get("board_mutated"))
        return {
            "pending_tool_name": None,
            "pending_tool_args": {},
            "tool_calls": calls,
            "tool_observations": observations,
            "approval_ids": approvals,
            "board_mutated": mutated,
            "approval_created": bool(approvals),
            "tasks_created": int(state.get("tasks_created") or 0)
            + int(result.get("tasks_created") or 0),
            "context_items_created": int(state.get("context_items_created") or 0)
            + int(result.get("context_items_created") or 0),
            "iteration": int(state.get("iteration", 0)) + 1,
        }

    async def _node_output_guardrail(self, state: LiodGraphState) -> dict[str, Any]:
        safe_answer = redact_sensitive_output(state.get("final_answer") or "")
        if not safe_answer.strip():
            safe_answer = "Mình chưa có đủ dữ liệu để trả lời chính xác cho yêu cầu này."
        provider = self._capturing_recorder.last_provider or self._router.llm.name
        model = self._capturing_recorder.last_model or getattr(self._router.llm, "model", None)
        return {
            "final_answer": safe_answer,
            "provider": provider,
            "model": model,
        }

    async def run_turn(
        self,
        *,
        user_message: str,
        thread_id: str = "default",
        exclude_message_id: uuid.UUID | None = None,
        language: str = "vi",
        response_style: str = "concise",
        custom_instructions: str = "",
    ) -> dict[str, Any]:
        """Run one complete user -> Liod agent turn cleanly inside LangGraph."""
        started = time.perf_counter()
        initial: LiodGraphState = {
            "user_message": user_message,
            "thread_id": thread_id,
            "exclude_message_id": str(exclude_message_id) if exclude_message_id else None,
            "language": language,
            "response_style": response_style,
            "custom_instructions": custom_instructions,
            "trace_id": new_trace_id(),
            "iteration": 0,
            "tool_calls": [],
            "tool_observations": [],
            "approval_ids": [],
            "board_mutated": False,
            "approval_created": False,
            "tasks_created": 0,
            "context_items_created": 0,
        }
        out = await self._compiled.ainvoke(initial, config={"recursion_limit": 24})
        latency_ms = int((time.perf_counter() - started) * 1000)
        return {
            "blocked": bool(out.get("blocked", False)),
            "answer": out.get("final_answer", ""),
            "tool_calls": out.get("tool_calls", []),
            "approval_ids": out.get("approval_ids", []),
            "board_mutated": bool(out.get("board_mutated", False)),
            "approval_created": bool(out.get("approval_created", False)),
            "tasks_created": int(out.get("tasks_created") or 0),
            "context_items_created": int(out.get("context_items_created") or 0),
            "provider": out.get("provider"),
            "model": out.get("model"),
            "latency_ms": latency_ms,
        }
