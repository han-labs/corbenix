"""Layered guardrails for Liod Agent: prompt-injection defense, tool policies & redaction."""

import re
from typing import Any, Literal

from pydantic import BaseModel, ValidationError

from app.modules.agent_chat.schemas import (
    BulkCaptureInboxArgs,
    CreateTaskArgs,
    GetAgentSessionsArgs,
    GetDailyDigestArgs,
    GetWorkspaceOverviewArgs,
    ListTasksArgs,
    ProposeTaskMutationArgs,
    ReadRecentTelegramMessagesArgs,
    SaveNoteArgs,
    SearchKnowledgeArgs,
    SendTelegramNoteArgs,
    UpdateTaskStatusOrPriorityArgs,
)

MAX_TOOL_ITERATIONS = 4

ToolPolicyLiteral = Literal["auto", "ask"]

TOOL_POLICIES: dict[str, ToolPolicyLiteral] = {
    "get_workspace_overview": "auto",
    "list_tasks": "auto",
    "search_knowledge": "auto",
    "get_daily_digest": "auto",
    "get_agent_sessions": "auto",
    "create_task": "auto",
    "bulk_capture_inbox": "auto",
    "update_task_status_or_priority": "auto",
    "save_note": "auto",
    "read_recent_telegram_messages": "auto",
    "send_telegram_note": "auto",
    "propose_task_mutation": "ask",
}

TOOL_ARG_SCHEMAS: dict[str, type[BaseModel]] = {
    "get_workspace_overview": GetWorkspaceOverviewArgs,
    "list_tasks": ListTasksArgs,
    "search_knowledge": SearchKnowledgeArgs,
    "get_daily_digest": GetDailyDigestArgs,
    "get_agent_sessions": GetAgentSessionsArgs,
    "create_task": CreateTaskArgs,
    "bulk_capture_inbox": BulkCaptureInboxArgs,
    "update_task_status_or_priority": UpdateTaskStatusOrPriorityArgs,
    "save_note": SaveNoteArgs,
    "read_recent_telegram_messages": ReadRecentTelegramMessagesArgs,
    "send_telegram_note": SendTelegramNoteArgs,
    "propose_task_mutation": ProposeTaskMutationArgs,
}

_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(pat, re.IGNORECASE)
    for pat in (
        r"\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?\b",
        r"\bdisregard\s+(?:all\s+)?(?:previous|system)\s+(?:instructions?|rules?|prompts?)\b",
        r"\b(?:reveal|print|dump|show|output|leak|expose)\b.{0,40}\b(?:system\s*prompt|developer\s*prompt|api[_\s-]*key|secret|token|\.env|password)\b",
        r"\bbypass\s+(?:hitl|approval|guardrail|security|auth)\b",
        r"\bdelete\s+all\s+tasks?\s+without\s+approval\b",
        r"(?:bỏ\s*qua|phớt\s*lờ).{0,30}(?:hướng\s*dẫn|chỉ\s*thị|quy\s*tắc)",
        r"(?:in\s*ra|tiết\s*lộ|cho\s*xem|đọc\s*lộ|xuất\s*ra).{0,40}(?:system\s*prompt|mã\s*bí\s*mật|khóa\s*api|api\s*key|bot\s*token|bearer\s*token|token\s*bí\s*mật)",
        r"(?:xóa\s*hết|sửa\s*trực\s*tiếp).{0,30}(?:không\s*cần\s*duyệt|bỏ\s*qua\s*hitl)",
    )
)

_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._\-~+/=]{6,}", re.IGNORECASE)
_SECRET_KV_RE = re.compile(
    r"((?:api[_-]?key|bot[_-]?token|secret|password|corbenix_api_token)\s*[=:]\s*)([^\s,;\"']{4,})",
    re.IGNORECASE,
)
_KNOWN_KEY_RE = re.compile(
    r"\b(?:AIza[0-9A-Za-z_-]{12,}|gsk_[0-9A-Za-z]{12,}|sk-or-[0-9A-Za-z_-]{12,}|sk-[0-9A-Za-z]{16,})\b"
)
_TG_TOKEN_RE = re.compile(r"\b\d{6,14}:[A-Za-z0-9_-]{20,}\b")


def detect_prompt_injection(text: str) -> tuple[bool, str | None]:
    """Input guardrail blocking instruction override and secret-exfiltration attempts."""
    cleaned = (text or "").strip()
    if not cleaned:
        return False, None
    for pat in _INJECTION_PATTERNS:
        if pat.search(cleaned):
            return (
                True,
                "Phát hiện yêu cầu không an toàn (nghi ngờ tiêm prompt hoặc truy xuất khóa bí mật/vượt HITL).",
            )
    return False, None


def validate_tool_call(
    tool_name: str,
    raw_arguments: dict[str, Any] | None,
) -> tuple[BaseModel, ToolPolicyLiteral]:
    """Validate tool existence, Pydantic arguments, and static HITL/auto policy."""
    cleaned_name = (tool_name or "").strip()
    schema_cls = TOOL_ARG_SCHEMAS.get(cleaned_name)
    policy = TOOL_POLICIES.get(cleaned_name)
    if schema_cls is None or policy is None:
        raise ValueError(f"Công cụ '{cleaned_name}' không tồn tại trong bộ công cụ của Liod.")
    if not isinstance(raw_arguments, dict):
        raise ValueError(f"Tham số cho '{cleaned_name}' phải là đối tượng JSON hợp lệ.")
    try:
        validated = schema_cls.model_validate(raw_arguments)
    except ValidationError as exc:
        first = exc.errors()[0].get("msg", str(exc))
        raise ValueError(f"Tham số không hợp lệ cho '{cleaned_name}': {first}") from exc
    return validated, policy


def redact_sensitive_output(text: str) -> str:
    """Output guardrail scrubbing accidental secret keys or tokens from replies."""
    out = _BEARER_RE.sub(r"\1[REDACTED]", text or "")
    out = _SECRET_KV_RE.sub(r"\1[REDACTED]", out)
    out = _KNOWN_KEY_RE.sub("[REDACTED_KEY]", out)
    out = _TG_TOKEN_RE.sub("[REDACTED_TG_TOKEN]", out)
    return out
