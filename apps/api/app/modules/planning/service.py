"""Planning service: deterministic two-tier workspace, alerts, and micro-step drafting."""

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
import uuid
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.llm_router import LLMRouter
from app.core.telemetry import TelemetryRecorder, TraceContext
from app.modules.planning import repository
from app.modules.planning.models import Task

TIER1_LIMIT = 3
OVERLOAD_THRESHOLD = 3
STALE_DAYS = 5
TRASH_RETENTION_DAYS = 7
DONE_ARCHIVE_DAYS = 7
LIFE_AREAS: tuple[str, ...] = ("work", "study", "personal_project", "life")


class FirstStepDraft(BaseModel):
    """Validated LLM output for the `first_step` prompt (2-5 minute micro-step)."""

    action: str = Field(min_length=1, max_length=300)
    minutes: int = Field(ge=2, le=5)


@dataclass(frozen=True)
class TaskSummary:
    id: uuid.UUID
    title: str
    description: str | None
    life_area: str
    due_at: datetime | None
    is_important: bool
    tier1_pinned_at: datetime | None
    inbox_unreviewed: bool
    first_step: str | None
    raw_inbox_id: uuid.UUID | None
    created_at: datetime
    last_touched_at: datetime
    is_overdue: bool = False
    is_urgent: bool = False


@dataclass(frozen=True)
class OverloadDay:
    date: str  # ISO local (Asia/Ho_Chi_Minh) calendar date
    count: int
    task_ids: list[uuid.UUID]
    is_past: bool


@dataclass(frozen=True)
class TierTwoGroup:
    count: int
    items: list[TaskSummary] = field(default_factory=list)


@dataclass(frozen=True)
class Workspace:
    tier1: list[TaskSummary]
    tier1_overflow_count: int
    tier2: dict[str, TierTwoGroup]
    overload_days: list[OverloadDay]
    stale_tasks: list[TaskSummary]
    open_total: int
    completed_today: int


def _to_summary(row: object) -> TaskSummary:
    m = row  # SQLAlchemy RowMapping
    return TaskSummary(
        id=m["id"], title=m["title"], description=m.get("description"),
        life_area=m["life_area"], due_at=m["due_at"], is_important=m["is_important"],
        tier1_pinned_at=m.get("tier1_pinned_at"), inbox_unreviewed=m.get("inbox_unreviewed", False),
        first_step=m.get("first_step"), raw_inbox_id=m.get("raw_inbox_id"),
        created_at=m.get("created_at"), last_touched_at=m["last_touched_at"],
        is_overdue=bool(m.get("is_overdue", False)), is_urgent=bool(m.get("is_urgent", False)),
    )


class PlanningService:
    def __init__(self, session: AsyncSession, *, user_id: uuid.UUID | None = None,
                 timezone: str | None = None):
        settings = get_settings()
        self._session = session
        self._user_id = user_id or settings.corbenix_default_user_id
        self._tz_name = timezone or settings.timezone
        self._tz = ZoneInfo(self._tz_name)

    @staticmethod
    def _require_aware(now: datetime | None) -> datetime:
        now = now or datetime.now(UTC)
        if now.tzinfo is None:
            raise ValueError("now_utc must be timezone-aware.")
        return now

    async def get_two_tier_workspace(
        self,
        now_utc: datetime | None = None,
        *,
        overload_threshold: int = OVERLOAD_THRESHOLD,
        stale_days: int = STALE_DAYS,
    ) -> Workspace:
        """Tier 1 = top 3 by strict deterministic rank; Tier 2 = 100% of the remaining active tasks.

        `tier1_overflow_count` is the number of urgent/important/pinned tasks that did not
        fit in Tier 1 (rendered as "+N more"). Done/archived tasks are excluded.
        """
        now = self._require_aware(now_utc)
        rows = await repository.ranked_open_tasks(self._session, self._user_id, now)
        tasks = [_to_summary(r) for r in rows]
        tier1, rest = tasks[:TIER1_LIMIT], tasks[TIER1_LIMIT:]
        grouped: dict[str, list[TaskSummary]] = {area: [] for area in LIFE_AREAS}
        for task in rest:
            grouped[task.life_area].append(task)
        local_now = now.astimezone(self._tz)
        day_start = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
        completed = await repository.count_completed_between(
            self._session, self._user_id, day_start, day_start + timedelta(days=1)
        )
        return Workspace(
            tier1=tier1,
            tier1_overflow_count=sum(1 for t in rest if t.is_urgent),
            tier2={a: TierTwoGroup(len(items), items) for a, items in grouped.items()},
            overload_days=await self.overload_days(now, threshold=overload_threshold),
            stale_tasks=await self.stale_tasks(now, days=stale_days),
            open_total=len(tasks),
            completed_today=completed,
        )

    async def overload_days(self, now_utc: datetime | None = None,
                            threshold: int = OVERLOAD_THRESHOLD) -> list[OverloadDay]:
        """Local (VN) calendar days holding >= `threshold` open deadlines."""
        now = self._require_aware(now_utc)
        today = now.astimezone(self._tz).date()
        rows = await repository.overload_days(
            self._session, self._user_id, self._tz_name, threshold
        )
        return [
            OverloadDay(r["due_date"].isoformat(), int(r["task_count"]), list(r["task_ids"]),
                        r["due_date"] < today)
            for r in rows
        ]

    async def stale_tasks(self, now_utc: datetime | None = None,
                          days: int = STALE_DAYS) -> list[TaskSummary]:
        """Open tasks untouched for strictly more than `days` days."""
        now = self._require_aware(now_utc)
        rows = await repository.stale_tasks(self._session, self._user_id, now, days)
        return [
            TaskSummary(
                id=r["id"], title=r["title"], description=None, life_area=r["life_area"],
                due_at=r["due_at"], is_important=r["is_important"], tier1_pinned_at=None,
                inbox_unreviewed=False, first_step=None, raw_inbox_id=None,
                created_at=r["created_at"], last_touched_at=r["last_touched_at"],
            )
            for r in rows
        ]

    async def set_pinned(self, task_id: uuid.UUID, pinned: bool,
                         now_utc: datetime | None = None) -> bool:
        """Manual Tier-1 pin/unpin. Returns False if the task does not exist for this user."""
        task = await repository.get_task(self._session, self._user_id, task_id)
        if task is None:
            return False
        task.tier1_pinned_at = self._require_aware(now_utc) if pinned else None
        await self._session.flush()
        return True

    async def generate_first_step(
        self,
        task_id: uuid.UUID,
        router: LLMRouter,
        *,
        context_titles: list[str] | None = None,
        recorder: TelemetryRecorder | None = None,
        trace: TraceContext | None = None,
    ) -> FirstStepDraft | None:
        """Draft and store a 2-5 minute micro-step. Only `first_step` is written; the LLM
        never changes ranking, status, importance, or visibility."""
        task = await repository.get_task(self._session, self._user_id, task_id)
        if task is None:
            return None
        draft = await router.complete_structured(
            "first_step",
            {
                "title": task.title,
                "description": task.description or "",
                "context_titles": "; ".join(context_titles or []),
            },
            FirstStepDraft,
            trace=trace or TraceContext(graph_name="planning", node_name="first_step"),
            recorder=recorder,
        )
        task.first_step = draft.action
        await self._session.flush()
        return draft

    async def archive_old_done_tasks(
        self,
        older_than_days: int = DONE_ARCHIVE_DAYS,
        now_utc: datetime | None = None,
    ) -> list[Task]:
        """Archive non-deleted `done` tasks completed before `now - older_than_days`."""
        now = self._require_aware(now_utc)
        cutoff = now - timedelta(days=max(1, older_than_days))
        return await repository.archive_old_done_tasks(
            self._session,
            self._user_id,
            cutoff_utc=cutoff,
            now_utc=now,
        )

    async def purge_expired_trash(
        self,
        retention_days: int = TRASH_RETENTION_DAYS,
        now_utc: datetime | None = None,
    ) -> int:
        """Permanently purge soft-deleted Trash tasks older than `retention_days`."""
        now = self._require_aware(now_utc)
        cutoff = now - timedelta(days=max(1, retention_days))
        return await repository.purge_expired_trash(
            self._session,
            self._user_id,
            cutoff_utc=cutoff,
        )

    async def list_recently_completed(
        self,
        days: int = 7,
        now_utc: datetime | None = None,
    ) -> list[Task]:
        """Return non-deleted `done`/`archived` tasks completed within the last `days` days."""
        now = self._require_aware(now_utc)
        since = now - timedelta(days=max(1, days))
        return await repository.list_recently_completed(
            self._session,
            self._user_id,
            since_utc=since,
        )
