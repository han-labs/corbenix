"""Pydantic v2 schemas for the memory / document RAG module (Contract v3.0)."""

from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit
import uuid

from pydantic import BaseModel, Field, field_validator

LifeAreaLiteral = Literal["work", "study", "personal_project", "life"]


def validate_http_url(value: str | None) -> str | None:
    """Enforce WBR-01 safe URL validation: allow http:// or https:// with host only."""
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    parsed = urlsplit(trimmed)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL phải bắt đầu bằng http:// hoặc https:// hợp lệ.")
    return trimmed


class ContextItemCreateRequest(BaseModel):
    """Create payload for storing a knowledge item or URL."""

    title: str = Field(min_length=1, max_length=500)
    content: str = Field(default="")
    source_url: str | None = Field(default=None, max_length=2048)
    life_area: LifeAreaLiteral = "work"
    task_id: uuid.UUID | None = None
    raw_inbox_id: uuid.UUID | None = None

    @field_validator("title")
    @classmethod
    def _non_blank_title(cls, v: str) -> str:
        trimmed = v.strip()
        if not trimmed:
            raise ValueError("Context item title must not be blank.")
        return trimmed

    @field_validator("source_url")
    @classmethod
    def _validate_source_url(cls, v: str | None) -> str | None:
        return validate_http_url(v)


class ContextItemSchema(BaseModel):
    """Serialized context item matching `ContextItemSummary` in apps/web."""

    id: uuid.UUID
    raw_inbox_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    title: str
    content: str
    source_url: str | None = None
    life_area: LifeAreaLiteral
    score: float | None = None
    created_at: datetime | None = None


class DocumentUploadResponse(BaseModel):
    """Summary and persisted chunks returned by `POST /api/v1/context-items/upload-document`."""

    filename: str
    file_type: Literal["pdf", "md", "txt"]
    page_count: int
    chunks_created: int
    total_chars: int
    estimated_tokens: int
    items: list[ContextItemSchema]


class ContextAskRequest(BaseModel):
    """Request payload for cited Document RAG Q&A."""

    question: str = Field(min_length=1, max_length=1000)
    task_id: uuid.UUID | None = None
    life_area: LifeAreaLiteral | None = None
    top_k: int = Field(default=5, ge=1, le=10)
    max_context_tokens: int = Field(default=1600, ge=300, le=4000)

    @field_validator("question")
    @classmethod
    def _non_blank_question(cls, v: str) -> str:
        trimmed = v.strip()
        if not trimmed:
            raise ValueError("Câu hỏi không được để trống.")
        return trimmed


class ContextCitationSchema(BaseModel):
    """Source chunk citation included in a Document RAG answer."""

    item_id: uuid.UUID
    title: str
    excerpt: str
    source_url: str | None = None
    score: float
    matched_by: list[str]


class TokenBudgetStatsSchema(BaseModel):
    """Context-window packing statistics for observability."""

    used_tokens: int
    budget_tokens: int
    chunks_used: int
    chunks_dropped: int


class ContextAskResponse(BaseModel):
    """Grounded Document RAG response with citations and token budget telemetry."""

    question: str
    answer: str
    citations: list[ContextCitationSchema]
    token_budget: TokenBudgetStatsSchema
    provider: str
    model: str
    latency_ms: int
