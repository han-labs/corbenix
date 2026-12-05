"""APScheduler orchestration in Asia/Ho_Chi_Minh with extensible maintenance job hooks."""

from collections.abc import Awaitable, Callable
import logging
from typing import Any, Literal
from zoneinfo import ZoneInfo

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from app.config import Settings, get_settings
from app.core.db import AsyncSessionLocal
from app.modules.planning.rhythm_service import RhythmService

logger = logging.getLogger(__name__)

RhythmNotifier = Callable[[str, str], Awaitable[None]]
MaintenanceJobFn = Callable[[], Awaitable[Any]]

_rhythm_notifier: RhythmNotifier | None = None
_pending_maintenance_jobs: dict[str, tuple[MaintenanceJobFn, dict[str, Any]]] = {}
_active_scheduler: AsyncIOScheduler | None = None


def set_rhythm_notifier(notifier: RhythmNotifier | None) -> None:
    """Register an async delivery callback `(kind, message_text)` for scheduled briefings."""
    global _rhythm_notifier
    _rhythm_notifier = notifier


def _build_trigger(trigger_kwargs: dict[str, Any], tz: ZoneInfo) -> CronTrigger | IntervalTrigger:
    kwargs = dict(trigger_kwargs)
    kind = kwargs.pop("trigger", None)
    if kind is None:
        interval_keys = {"weeks", "days", "hours", "minutes", "seconds"}
        kind = "interval" if any(k in kwargs for k in interval_keys) else "cron"
    kwargs.setdefault("timezone", tz)
    if kind == "interval":
        return IntervalTrigger(**kwargs)
    return CronTrigger(**kwargs)


def register_maintenance_job(
    job_id: str,
    coro_fn: MaintenanceJobFn,
    trigger_kwargs: dict[str, Any],
) -> None:
    """Register a recurring background job (e.g., hourly approval expiry or 7d audio purge).

    Safe whether called before `start_scheduler()` or after the scheduler has already started.
    """
    _pending_maintenance_jobs[job_id] = (coro_fn, dict(trigger_kwargs))
    if _active_scheduler is not None and _active_scheduler.running:
        tz = ZoneInfo(get_settings().timezone)
        _active_scheduler.add_job(
            coro_fn,
            trigger=_build_trigger(trigger_kwargs, tz),
            id=job_id,
            replace_existing=True,
        )


def unregister_maintenance_job(job_id: str) -> None:
    """Remove a registered maintenance job if present."""
    _pending_maintenance_jobs.pop(job_id, None)
    if _active_scheduler is not None and _active_scheduler.running:
        if _active_scheduler.get_job(job_id) is not None:
            _active_scheduler.remove_job(job_id)


async def run_rhythm_job(kind: Literal["morning", "evening"]) -> str:
    """Generate a Morning/Evening briefing and forward it to the registered notifier."""
    settings = get_settings()
    async with AsyncSessionLocal() as session:
        preview = await RhythmService(
            session,
            user_id=settings.corbenix_default_user_id,
            timezone=settings.timezone,
        ).build_preview(kind)

    if _rhythm_notifier is not None:
        try:
            await _rhythm_notifier(kind, preview.message_text)
        except Exception:
            logger.exception("Failed delivering %s rhythm briefing to notifier", kind)
    return preview.message_text


def create_scheduler(settings: Settings | None = None) -> AsyncIOScheduler:
    """Create and configure AsyncIOScheduler with Daily Rhythm jobs in Asia/Ho_Chi_Minh."""
    cfg = settings or get_settings()
    tz = ZoneInfo(cfg.timezone)
    scheduler = AsyncIOScheduler(timezone=tz)

    scheduler.add_job(
        run_rhythm_job,
        trigger=CronTrigger(
            hour=cfg.morning_briefing_hour,
            minute=cfg.morning_briefing_minute,
            timezone=tz,
        ),
        args=["morning"],
        id="daily_morning_briefing",
        replace_existing=True,
    )
    scheduler.add_job(
        run_rhythm_job,
        trigger=CronTrigger(
            hour=cfg.evening_wrapup_hour,
            minute=cfg.evening_wrapup_minute,
            timezone=tz,
        ),
        args=["evening"],
        id="daily_evening_wrapup",
        replace_existing=True,
    )

    for job_id, (coro_fn, trigger_kwargs) in _pending_maintenance_jobs.items():
        scheduler.add_job(
            coro_fn,
            trigger=_build_trigger(trigger_kwargs, tz),
            id=job_id,
            replace_existing=True,
        )

    return scheduler


def start_scheduler(settings: Settings | None = None) -> AsyncIOScheduler:
    """Create and start the active AsyncIOScheduler instance."""
    global _active_scheduler
    scheduler = create_scheduler(settings)
    scheduler.start()
    _active_scheduler = scheduler
    return scheduler


def stop_scheduler() -> None:
    """Shutdown the active scheduler cleanly if running."""
    global _active_scheduler
    if _active_scheduler is not None:
        if _active_scheduler.running:
            _active_scheduler.shutdown(wait=False)
        _active_scheduler = None
