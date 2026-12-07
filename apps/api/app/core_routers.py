"""Core domain router & lifespan registration (owned by T-003 in Wave 2)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.modules.memory.router import router as memory_router
from app.modules.planning.router import (
    router as planning_router,
    set_pending_approvals_provider,
)
from app.modules.telemetry.router import router as telemetry_router
from app.modules.watchdog.router import router as watchdog_router
from app.scheduler import set_rhythm_notifier, start_scheduler, stop_scheduler


def register(app: FastAPI) -> None:
    """Register authenticated v1 core domain routers (Planning, Memory, Telemetry, Watchdog)."""
    app.include_router(planning_router)
    app.include_router(memory_router)
    app.include_router(telemetry_router)
    app.include_router(watchdog_router)


@asynccontextmanager
async def register_core_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Start and gracefully stop APScheduler in Asia/Ho_Chi_Minh timezone."""
    scheduler = start_scheduler()
    app.state.scheduler = scheduler
    try:
        yield
    finally:
        stop_scheduler()
        app.state.scheduler = None


__all__ = [
    "register",
    "register_core_lifespan",
    "set_pending_approvals_provider",
    "set_rhythm_notifier",
]
