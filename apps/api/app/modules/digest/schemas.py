"""Pydantic v2 schemas for Daily Tech Digest, Saved Archive, AI Sources, and Refresh (Contract v3.0)."""

from datetime import date, datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.memory.schemas import validate_http_url

DigestCategoryLiteral = Literal["ai_models", "engineering", "big_tech", "tooling"]
DigestSourceTypeLiteral = Literal["rss", "blog", "changelog"]


class DigestItemSchema(BaseModel):
    """Serialized digest item matching `DigestItem` in Contract v1.2–v3.0."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    source_name: str
    source_url: str
    category: DigestCategoryLiteral
    published_date: date
    summary: str
    key_takeaways: list[str] = Field(default_factory=list)
    reader_content: str = ""
    citation_grounded: bool = True
    is_saved: bool
    is_read: bool
    created_at: datetime


class DigestFeedResponse(BaseModel):
    """Response for `GET /api/v1/digest`."""

    items: list[DigestItemSchema] = Field(default_factory=list)
    selected_date: str | None = None
    available_dates: list[str] = Field(default_factory=list)
    saved_count: int = 0
    retention_days: int = 3


class DigestCreateRequest(BaseModel):
    """Create/upsert payload for `POST /api/v1/digest`."""

    title: str = Field(min_length=1, max_length=500)
    source_name: str = Field(min_length=1, max_length=128)
    source_url: str = Field(min_length=1, max_length=2048)
    category: DigestCategoryLiteral = "engineering"
    published_date: date | None = None
    summary: str = Field(min_length=1)
    key_takeaways: list[str] = Field(default_factory=list)
    reader_content: str = ""
    citation_grounded: bool = True
    is_saved: bool = False
    is_read: bool = False

    @field_validator("title", "source_name", "summary")
    @classmethod
    def _non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be blank.")
        return cleaned

    @field_validator("source_url")
    @classmethod
    def _safe_url(cls, value: str) -> str:
        validated = validate_http_url(value)
        if validated is None:
            raise ValueError("source_url must not be empty.")
        return validated


class DigestSourceSchema(BaseModel):
    """Serialized AI digest whitelist source."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    feed_url: str
    source_type: DigestSourceTypeLiteral
    enabled: bool
    last_fetched_at: datetime | None = None


class DigestSourceCreateRequest(BaseModel):
    """Create/enable payload for `POST /api/v1/digest/sources`."""

    name: str = Field(min_length=1, max_length=128)
    feed_url: str = Field(min_length=1, max_length=2048)
    source_type: DigestSourceTypeLiteral = "rss"
    enabled: bool = True

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Source name must not be blank.")
        return cleaned

    @field_validator("feed_url")
    @classmethod
    def _clean_feed_url(cls, value: str) -> str:
        validated = validate_http_url(value)
        if validated is None:
            raise ValueError("feed_url must not be empty.")
        return validated


class DigestSourceUpdateRequest(BaseModel):
    """Partial update payload for `PATCH /api/v1/digest/sources/{source_id}`."""

    name: str | None = Field(default=None, min_length=1, max_length=128)
    source_type: DigestSourceTypeLiteral | None = None
    enabled: bool | None = None

    @field_validator("name")
    @classmethod
    def _clean_optional_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Source name must not be blank.")
        return cleaned


class DigestSourceDeleteResponse(BaseModel):
    """Deletion receipt for `DELETE /api/v1/digest/sources/{source_id}`."""

    deleted: bool
    id: uuid.UUID


class DigestRefreshResponse(BaseModel):
    """Summary returned by `POST /api/v1/digest/refresh`."""

    sources_checked: int
    fetched: int
    deduped: int
    drama_filtered: int
    rejected_ungrounded: int
    published: int
    items: list[DigestItemSchema] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)

