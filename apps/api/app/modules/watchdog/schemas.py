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


class WatchdogConfigSchema(BaseModel):
    """Persisted or default per-user Watchdog Station alert preferences (Contract v3.4)."""

    telegram_alerts_enabled: bool = True
    watch_codex: bool = True
    watch_antigravity: bool = True
    notify_done: bool = True
    notify_waiting_approval: bool = True
    notify_error: bool = True
    notify_stalled: bool = True
    stall_minutes: int = 8
    long_command_stall_minutes: int = 20
    cooldown_seconds: int = 300
    updated_at: datetime | None = None


class WatchdogConfigUpdate(BaseModel):
    """Partial update payload for `PUT /api/v1/watchdog/config`."""

    telegram_alerts_enabled: bool | None = None
    watch_codex: bool | None = None
    watch_antigravity: bool | None = None
    notify_done: bool | None = None
    notify_waiting_approval: bool | None = None
    notify_error: bool | None = None
    notify_stalled: bool | None = None
    stall_minutes: int | None = Field(default=None, ge=2, le=60)
    long_command_stall_minutes: int | None = Field(default=None, ge=5, le=120)
    cooldown_seconds: int | None = Field(default=None, ge=30, le=3600)


class WatchdogTestAlertRequest(BaseModel):
    """Optional tool preview selector for `POST /api/v1/watchdog/test-alert`."""

    tool_name: Literal["codex", "antigravity"] = "codex"


class WatchdogTestAlertResponse(BaseModel):
    """Result of building and attempting delivery of a sample Watchdog Telegram alert."""

    ok: bool
    delivered: bool
    message: str
    preview_text: str
