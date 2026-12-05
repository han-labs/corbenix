"""Core domain router & lifespan registration stub (owned by T-003 in Wave 2)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI


def register(app: FastAPI) -> None:
    """Register core domain API routers (Planning, Memory, Telemetry, Watchdog)."""
    _ = app


@asynccontextmanager
async def register_core_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage core domain lifecycle hooks such as APScheduler (implemented in T-003)."""
    _ = app
    yield
