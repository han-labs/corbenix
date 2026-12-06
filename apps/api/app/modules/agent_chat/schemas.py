"""Pydantic v2 schemas for Liod multi-turn chat REST endpoints and validated tools."""

from datetime import datetime
from typing import Any, Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.planning.schemas import LifeAreaLiteral, TaskStatusLiteral


def _clean_thread_id(value: str | None) -> str:
    cleaned = (value or "default").strip()
    return cleaned or "default"


class ToolCallRecordSchema(BaseModel):
    """Normalized record of one Liod workspace tool call executed during a turn."""

    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    summary: str
    status: str = "ok"


class ChatMessageSchema(BaseModel):
    """Serialized conversation turn returned in chat history and POST responses."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    thread_id: str
    role: Literal["user", "assistant"]
    content: str
    tool_calls: list[ToolCallRecordSchema] = Field(default_factory=list)
    approval_ids: list[str] = Field(default_factory=list)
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


class ChatClearResponse(BaseModel):
    """Response body for `DELETE /api/v1/agent-chat/history`."""

    cleared: bool
    thread_id: str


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
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("title")
    @classmethod
    def _non_blank_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Tiêu đề đầu việc không được để trống.")
        return cleaned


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


class LiodPlanOutput(BaseModel):
    """Structured ReAct planner decision emitted by Liod per loop iteration."""

    action: Literal["call_tool", "final_answer"]
    tool_name: str | None = None
    arguments: dict[str, Any] = Field(default_factory=dict)
    answer: str | None = None
