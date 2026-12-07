"""Pydantic v2 schemas for Liod chat, 3-tier user memories, inline HITL approvals & tools."""

from datetime import datetime
import re
from typing import Any, Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.planning.schemas import LifeAreaLiteral, TaskStatusLiteral

MemoryCategoryLiteral = Literal["project", "preference", "habit", "fact", "priority_rule"]
MemorySourceLiteral = Literal["web_chat", "telegram", "manual"]


def _clean_thread_id(value: str | None) -> str:
    cleaned = (value or "default").strip()
    return cleaned or "default"


def normalize_memory_key(raw: str) -> str:
    cleaned = re.sub(r"[^a-z0-9:_-]+", "_", (raw or "").strip().lower())
    cleaned = cleaned.strip("_:-")
    return cleaned[:128] or f"fact:{uuid.uuid4().hex[:8]}"


class ToolCallRecordSchema(BaseModel):
    """Normalized record of one Liod workspace tool call executed during a turn."""

    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    summary: str
    status: str = "ok"


class ChatInlineApprovalSchema(BaseModel):
    """Compact serialized `PendingApproval` attached to Liod bubbles for inline UI buttons."""

    id: uuid.UUID
    action_type: str
    summary_text: str
    status: str
    expires_at: datetime


class ChatMessageSchema(BaseModel):
    """Serialized conversation turn returned in chat history and POST responses."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    thread_id: str
    role: Literal["user", "assistant"]
    content: str
    tool_calls: list[ToolCallRecordSchema] = Field(default_factory=list)
    approval_ids: list[str] = Field(default_factory=list)
    pending_approvals: list[ChatInlineApprovalSchema] = Field(default_factory=list)
    provider: str | None = None
    model: str | None = None
    latency_ms: int = 0
    created_at: datetime


class ChatHistoryResponse(BaseModel):
    """Response for `GET /api/v1/agent-chat/history`."""

    thread_id: str
    messages: list[ChatMessageSchema] = Field(default_factory=list)


class ChatSendRequest(BaseModel):
    """Request body for `POST /api/v1/agent-chat/messages`."""

    message: str = Field(min_length=1, max_length=2000)
    thread_id: str = Field(default="default", max_length=128)

    @field_validator("message")
    @classmethod
    def _non_blank_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Tin nhắn gửi Liod không được để trống.")
        return cleaned

    @field_validator("thread_id")
    @classmethod
    def _normalize_thread(cls, value: str) -> str:
        return _clean_thread_id(value)


class ChatTurnResponse(BaseModel):
    """Response body for `POST /api/v1/agent-chat/messages`."""

    thread_id: str
    user_message: ChatMessageSchema
    assistant_message: ChatMessageSchema
    board_mutated: bool = False
    approval_created: bool = False
    pending_approvals: list[ChatInlineApprovalSchema] = Field(default_factory=list)
    tasks_created: int = 0
    context_items_created: int = 0


class ChatClearResponse(BaseModel):
    """Response body for `DELETE /api/v1/agent-chat/history`."""

    cleared: bool
    thread_id: str


class ChatThreadCreateRequest(BaseModel):
    """Optional request body for `POST /api/v1/agent-chat/threads`."""

    title: str | None = Field(default=None, max_length=120)


class ChatThreadSummarySchema(BaseModel):
    """Thread metadata and latest preview returned by `/api/v1/agent-chat/threads`."""

    model_config = ConfigDict(from_attributes=True)

    thread_id: str
    title: str
    message_count: int = 0
    last_message_preview: str = ""
    created_at: datetime
    updated_at: datetime


class ChatThreadDeleteResponse(BaseModel):
    """Response body for `DELETE /api/v1/agent-chat/threads/{thread_id}`."""

    deleted: bool
    thread_id: str
    deleted_messages: int = 0


# ------------------------------------------------------------------ Long-Term User Memory Schemas


class UserMemorySchema(BaseModel):
    """Serialized durable long-term user memory returned to UI and telemetry."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    category: MemoryCategoryLiteral
    memory_key: str
    content: str
    source: MemorySourceLiteral
    confidence: float
    created_at: datetime
    updated_at: datetime


class UserMemoryUpsertRequest(BaseModel):
    """Manual upsert body for `POST /api/v1/agent-chat/memories`."""

    category: MemoryCategoryLiteral = "fact"
    memory_key: str = Field(min_length=1, max_length=128)
    content: str = Field(min_length=1, max_length=1000)
    confidence: float = Field(default=0.95, ge=0.1, le=1.0)

    @field_validator("memory_key")
    @classmethod
    def _clean_key(cls, value: str) -> str:
        cleaned = normalize_memory_key(value)
        if not cleaned:
            raise ValueError("memory_key không được để trống.")
        return cleaned

    @field_validator("content")
    @classmethod
    def _clean_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Nội dung ghi nhớ không được để trống.")
        return cleaned


class UserMemoryDeleteResponse(BaseModel):
    """Response body for `DELETE /api/v1/agent-chat/memories/{memory_id}`."""

    deleted: bool
    id: uuid.UUID


class ExtractedMemoryCandidate(BaseModel):
    category: MemoryCategoryLiteral = "fact"
    memory_key: str = Field(min_length=1, max_length=128)
    content: str = Field(min_length=1, max_length=500)
    confidence: float = Field(default=0.9, ge=0.1, le=1.0)


class LiodMemoryExtractOutput(BaseModel):
    memories: list[ExtractedMemoryCandidate] = Field(default_factory=list, max_length=5)


class CompactedSummaryOutput(BaseModel):
    """Structured semantic compaction output produced by `liod_summary_compact.yaml`."""

    summary_text: str = Field(min_length=1, max_length=2000)


class ConsolidationResponse(BaseModel):
    """Summary returned by Nightly Memory Consolidation & `POST /memories/consolidate`."""

    archived_done_count: int = 0
    purged_trash_count: int = 0
    memories_deduped: int = 0
    weekly_insight_updated: bool = False
    summary_message: str


# ------------------------------------------------------------------ Tool Argument Schemas


class GetWorkspaceOverviewArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ListTasksArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    life_area: LifeAreaLiteral | None = None
    status: TaskStatusLiteral | None = None
    search: str | None = Field(default=None, max_length=200)


class SearchKnowledgeArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=400)
    top_k: int = Field(default=5, ge=1, le=10)


class GetDailyDigestArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(default=5, ge=1, le=10)


class GetAgentSessionsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CreateTaskArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=300)
    life_area: LifeAreaLiteral = "work"
    due_at: str | None = Field(default=None, max_length=64)
    is_important: bool = False
    tier1_pinned: bool = False
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("title")
    @classmethod
    def _non_blank_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Tiêu đề đầu việc không được để trống.")
        return cleaned


class BulkCaptureInboxArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    raw_text: str = Field(min_length=1, max_length=4000)

    @field_validator("raw_text")
    @classmethod
    def _non_blank_raw(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Nội dung ghi nhận không được để trống.")
        return cleaned


class UpdateTaskStatusOrPriorityArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_task_id_or_title: str = Field(min_length=1, max_length=300)
    status: TaskStatusLiteral | None = None
    tier1_pinned: bool | None = None
    is_important: bool | None = None

    @model_validator(mode="after")
    def _require_at_least_one_field(self) -> "UpdateTaskStatusOrPriorityArgs":
        if self.status is None and self.tier1_pinned is None and self.is_important is None:
            raise ValueError(
                "Cần chỉ định ít nhất một thay đổi: status, tier1_pinned hoặc is_important."
            )
        return self


class SaveNoteArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=4000)
    source_url: str | None = Field(default=None, max_length=2048)
    life_area: LifeAreaLiteral = "personal_project"


class ProposeTaskMutationArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action_type: Literal["update_task", "reschedule_task", "delete_task"]
    target_task_id_or_title: str = Field(min_length=1, max_length=300)
    title: str | None = Field(default=None, max_length=300)
    due_at: str | None = Field(default=None, max_length=64)
    status: TaskStatusLiteral | None = None
    reason: str | None = Field(default=None, max_length=500)


class ReadRecentTelegramMessagesArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(default=5, ge=1, le=10)


class SendTelegramNoteArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=1500)

    @field_validator("message")
    @classmethod
    def _non_blank_note(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Nội dung ghi chú gửi Telegram không được để trống.")
        return cleaned


class LiodPlanOutput(BaseModel):
    """Structured ReAct planner decision emitted by Liod per loop iteration."""

    action: Literal["call_tool", "final_answer"]
    tool_name: str | None = None
    arguments: dict[str, Any] = Field(default_factory=dict)
    answer: str | None = None
