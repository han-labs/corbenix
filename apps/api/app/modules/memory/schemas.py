"""Pydantic v2 schemas for the memory / context module."""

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
