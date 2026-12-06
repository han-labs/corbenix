"""Pydantic v2 request and response schemas for the Watchdog engine (Contract v2.0)."""

from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, Field, field_validator

WatchdogStatus = Literal["running", "waiting_approval", "done", "error", "stalled"]


class WatcherSessionSchema(BaseModel):
    """Serialized local coding agent session for REST and WebSocket snapshots."""

    id: uuid.UUID
    tool_name: str
    session_key: str
    project_name: str | None = None
    status: str
    summary: str | None = None
    last_heartbeat_at: datetime


class WatchdogStateSchema(BaseModel):
    """Collection payload returned by GET /api/v1/watchdog/sessions."""

    mode: str
    sessions: list[WatcherSessionSchema]


class WatchdogEventInput(BaseModel):
    """Normalized incoming local watcher event accepted by POST /api/v1/watchdog/events."""

    tool_name: str = Field(..., min_length=1, max_length=64)
    session_key: str = Field(..., min_length=1, max_length=128)
    project_name: str | None = Field(default=None, max_length=255)
    status: WatchdogStatus
    summary: str | None = Field(default=None, max_length=1000)
    is_long_command: bool = False

    @field_validator("tool_name", "session_key", mode="before")
    @classmethod
    def _strip_required_strings(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                raise ValueError("Field must not be empty or whitespace-only.")
            return stripped
        return value

    @field_validator("project_name", "summary", mode="before")
    @classmethod
    def _normalize_optional_strings(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped if stripped else None
        return value


class WatchdogEventResponse(BaseModel):
    """Result of recording or sweeping a watcher session event."""

    session: WatcherSessionSchema
    notified: bool
    alert_text: str | None = None


class WatchdogDeleteResponse(BaseModel):
    """Confirmation payload returned when deleting/dismissing a watcher session."""

    deleted: bool
    session_key: str
