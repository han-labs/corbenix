"""Pydantic v2 schemas for Inbox Capture, Raw Provenance, and Lossless Extraction."""

from datetime import datetime
from typing import Any, Literal
import uuid

from pydantic import BaseModel, Field, field_validator

from app.modules.memory.schemas import validate_http_url

SourceChannelLiteral = Literal[
    "telegram_text",
    "telegram_voice",
    "telegram_image",
    "telegram_forward",
    "web",
]
MediaKindLiteral = Literal["none", "audio", "image"]
ProcessingStatusLiteral = Literal["pending", "processed", "fallback_raw", "failed"]
LifeAreaLiteral = Literal["work", "study", "personal_project", "life"]
MutationActionLiteral = Literal["update_task", "delete_task", "reschedule_task"]


class InboxCaptureRequest(BaseModel):
    """JSON capture request payload matching `InboxCaptureInput` in apps/web."""

    text: str = Field(min_length=1, max_length=20_000)
    source_channel: SourceChannelLiteral = "web"
    external_message_id: str | None = Field(default=None, max_length=128)

    @field_validator("text")
    @classmethod
    def _validate_text(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Capture text must not be blank.")
        return trimmed


class InboxCaptureResponse(BaseModel):
    """Response payload matching `InboxCaptureResponse` in apps/web."""

    raw_id: uuid.UUID
    processing_status: ProcessingStatusLiteral
    summary_message: str
    tasks_created: int = 0
    context_items_created: int = 0
    pending_approval_ids: list[uuid.UUID] = Field(default_factory=list)
    deduplicated: bool = False


class InboxRawRecordSchema(BaseModel):
    """Raw provenance payload matching `InboxRawRecord` in apps/web."""

    id: uuid.UUID
    source_channel: SourceChannelLiteral
    external_message_id: str | None = None
    raw_text: str
    transcript_text: str | None = None
    has_media: bool
    media_kind: MediaKindLiteral
    media_purged_at: datetime | None = None
    processing_status: ProcessingStatusLiteral
    error_message: str | None = None
    created_at: datetime


class ExtractedTask(BaseModel):
    """Single task candidate emitted by LLM capture/repair prompts."""

    title: str = Field(min_length=1, max_length=500)
    description: str | None = None
    life_area: LifeAreaLiteral = "work"
    due_phrase: str | None = None
    due_iso_vn: str | None = None

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("Task title must not be blank.")
        return cleaned[:500]


class ExtractedContextItem(BaseModel):
    """Context note or URL candidate emitted by LLM capture/repair prompts."""

    title: str = Field(min_length=1, max_length=500)
    content: str = ""
    source_url: str | None = Field(default=None, max_length=2048)
    life_area: LifeAreaLiteral = "work"

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        return cleaned[:500] if cleaned else "Tài liệu tham khảo"

    @field_validator("source_url")
    @classmethod
    def _validate_source_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)


class ExtractedMutation(BaseModel):
    """Requested change to an existing task; MUST pass HITL before execution."""

    action_type: MutationActionLiteral
    target_hint: str = Field(min_length=1, max_length=500)
    proposed_title: str | None = Field(default=None, max_length=500)
    proposed_description: str | None = None
    proposed_life_area: LifeAreaLiteral | None = None
    proposed_status: Literal["open", "done", "archived"] | None = None
    due_phrase: str | None = None
    due_iso_vn: str | None = None
    reason_vi: str = ""


class CaptureExtractionResult(BaseModel):
    """Structured LLM extraction output for `inbox_capture` and `inbox_repair`."""

    tasks: list[ExtractedTask] = Field(default_factory=list)
    context_items: list[ExtractedContextItem] = Field(default_factory=list)
    mutations: list[ExtractedMutation] = Field(default_factory=list)


class NormalizedTaskCandidate(BaseModel):
    title: str
    description: str | None = None
    life_area: LifeAreaLiteral = "work"
    due_at: datetime | None = None
    due_phrase: str | None = None
    ambiguous_date: bool = False


class NormalizedMutationCandidate(BaseModel):
    action_type: MutationActionLiteral
    target_task_id: uuid.UUID
    target_task_title: str
    proposed_payload: dict[str, Any]
    summary_text: str


class NormalizedCapturePlan(BaseModel):
    tasks: list[NormalizedTaskCandidate] = Field(default_factory=list)
    context_items: list[ExtractedContextItem] = Field(default_factory=list)
    mutations: list[NormalizedMutationCandidate] = Field(default_factory=list)
    unmatched_mutation_notes: list[str] = Field(default_factory=list)
    injection_blocked: bool = False
