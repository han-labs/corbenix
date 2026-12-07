"""Pydantic v2 schemas for the planning domain and Dashboard Contract v1.0."""

from datetime import datetime
from typing import Any, Literal
import uuid

from pydantic import BaseModel, Field, field_validator

from app.modules.memory.schemas import ContextItemSchema
from app.modules.watchdog.schemas import WatchdogStateSchema

LifeAreaLiteral = Literal["work", "study", "personal_project", "life"]
TaskStatusLiteral = Literal["open", "in_progress", "done", "archived"]
TaskCreateStatusLiteral = Literal["open", "in_progress", "done"]


class TaskSummarySchema(BaseModel):
    """Task wire shape matching `TaskSummary` in apps/web/src/types/corbenix.ts."""

    id: uuid.UUID
    raw_inbox_id: uuid.UUID | None = None
    title: str
    description: str | None = None
    life_area: LifeAreaLiteral
    status: TaskStatusLiteral
    due_at: datetime | None = None
    is_important: bool
    tier1_pinned_at: datetime | None = None
    inbox_unreviewed: bool
    first_step: str | None = None
    last_touched_at: datetime
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class TaskWithContextSchema(TaskSummarySchema):
    """Tier-1 or detailed task view enriched with Context Pack items."""

    context_pack: list[ContextItemSchema] = Field(default_factory=list)


class TaskCreateRequest(BaseModel):
    """Manual task creation payload (`POST /api/v1/tasks`)."""

    title: str = Field(min_length=1, max_length=500)
    description: str | None = None
    life_area: LifeAreaLiteral = "work"
    status: TaskCreateStatusLiteral = "open"
    due_at: datetime | None = None
    is_important: bool = False
    tier1_pinned: bool = False
    first_step: str | None = Field(default=None, max_length=500)

    @field_validator("title")
    @classmethod
    def _validate_title(cls, v: str) -> str:
        trimmed = v.strip()
        if not trimmed:
            raise ValueError("Task title must not be blank.")
        return trimmed


class TaskUpdateRequest(BaseModel):
    """Partial task update payload (`PATCH /api/v1/tasks/{id}`)."""

    title: str | None = Field(default=None, min_length=1, max_length=500)
    description: str | None = None
    life_area: LifeAreaLiteral | None = None
    status: TaskStatusLiteral | None = None
    due_at: datetime | None = None
    is_important: bool | None = None
    tier1_pinned: bool | None = None
    inbox_unreviewed: bool | None = None
    first_step: str | None = Field(default=None, max_length=500)

    @field_validator("title")
    @classmethod
    def _validate_title_if_set(cls, v: str | None) -> str | None:
        if v is None:
            return None
        trimmed = v.strip()
        if not trimmed:
            raise ValueError("Task title must not be blank.")
        return trimmed


class OverloadDaySchema(BaseModel):
    """Overloaded VN calendar day matching `OverloadDay` in apps/web."""

    date: str
    task_count: int
    task_titles: list[str] = Field(default_factory=list)


class DashboardAlertsSchema(BaseModel):
    """Deterministic SQL alert metrics for Dashboard Zone 3."""

    overload_days: list[OverloadDaySchema]
    stale_tasks: list[TaskSummarySchema]
    completed_today: int
    open_total: int


class Tier2BucketSchema(BaseModel):
    """Grouped Tier-2 items per fixed life area."""

    count: int
    items: list[TaskSummarySchema]


class DashboardResponseSchema(BaseModel):
    """Complete Dashboard payload matching `DashboardResponse` in apps/web."""

    watchdog: WatchdogStateSchema
    tier1: list[TaskWithContextSchema]
    tier1_overflow_count: int = 0
    alerts: DashboardAlertsSchema
    tier2: dict[LifeAreaLiteral, Tier2BucketSchema]
    pending_approvals: list[dict[str, Any]] = Field(default_factory=list)


class RhythmPreviewSchema(BaseModel):
    """Deterministic Daily Rhythm message preview (`morning` | `evening`)."""

    kind: Literal["morning", "evening"]
    generated_at: datetime
    message_text: str


class TrashedTaskSchema(BaseModel):
    """Task currently held in the 7-day soft-delete Trash."""

    id: uuid.UUID
    title: str
    life_area: LifeAreaLiteral
    status: TaskStatusLiteral
    due_at: datetime | None = None
    deleted_at: datetime
    purge_at: datetime


class TrashListResponseSchema(BaseModel):
    """Response payload for `GET /api/v1/tasks/trash`."""

    retention_days: int = 7
    items: list[TrashedTaskSchema] = Field(default_factory=list)
