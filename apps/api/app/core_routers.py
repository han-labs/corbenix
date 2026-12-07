"""Core domain router & lifespan registration (owned by T-003 / extended by T-015)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.config import get_settings
from app.core.db import AsyncSessionLocal
from app.modules.memory.router import router as memory_router
from app.modules.planning.router import (
    router as planning_router,
    set_pending_approvals_provider,
)
from app.modules.telemetry.router import router as telemetry_router
from app.modules.watchdog.router import router as watchdog_router
from app.modules.watchdog.service import (
    LONG_COMMAND_STALLED_SECONDS,
    WatchdogService,
    set_watchdog_notifier,
)
from app.scheduler import (
    register_maintenance_job,
    set_rhythm_notifier,
    start_scheduler,
    stop_scheduler,
    unregister_maintenance_job,
)

WATCHDOG_SWEEP_JOB_ID = "watchdog_stalled_sweep"


async def _run_watchdog_stalled_sweep() -> int:
    """Periodic 60s maintenance job marking idle agent sessions as stalled."""
    settings = get_settings()
    default_seconds = max(60, settings.watchdog_stalled_minutes * 60)
    async with AsyncSessionLocal() as session:
        transitioned = await WatchdogService(
            session, user_id=settings.corbenix_default_user_id
        ).sweep_stalled_sessions(
            default_stalled_seconds=default_seconds,
            long_stalled_seconds=LONG_COMMAND_STALLED_SECONDS,
            all_users=True,
        )
    return len(transitioned)


def register(app: FastAPI) -> None:
    """Register authenticated v1 core domain routers (Planning, Memory, Telemetry, Watchdog)."""
    app.include_router(planning_router)
    app.include_router(memory_router)
    app.include_router(telemetry_router)
    app.include_router(watchdog_router)


@asynccontextmanager
async def register_core_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Start and gracefully stop APScheduler in Asia/Ho_Chi_Minh timezone."""
    register_maintenance_job(
        WATCHDOG_SWEEP_JOB_ID,
        _run_watchdog_stalled_sweep,
        {"trigger": "interval", "seconds": 60},
    )
    scheduler = start_scheduler()
    app.state.scheduler = scheduler
    try:
        yield
    finally:
        unregister_maintenance_job(WATCHDOG_SWEEP_JOB_ID)
        stop_scheduler()
        app.state.scheduler = None


__all__ = [
    "register",
    "register_core_lifespan",
    "set_pending_approvals_provider",
    "set_rhythm_notifier",
    "set_watchdog_notifier",
]
