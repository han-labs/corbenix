"""Pydantic v2 response schemas for the watchdog module."""

from datetime import datetime
import uuid

from pydantic import BaseModel


class WatcherSessionSchema(BaseModel):
    """Serialized local agent session for Dashboard Zone 1."""

    id: uuid.UUID
    tool_name: str
    session_key: str
    project_name: str | None = None
    status: str
    summary: str | None = None
    last_heartbeat_at: datetime


class WatchdogStateSchema(BaseModel):
    """Honest Phase-2 standby / live session payload matching Contract v1.0."""

    mode: str
    sessions: list[WatcherSessionSchema]
