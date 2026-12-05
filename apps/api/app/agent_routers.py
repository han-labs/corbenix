"""Agent & channel router & lifespan registration stub (owned by T-004 in Wave 2)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI


def register(app: FastAPI) -> None:
    """Register agent & channel routers (Inbox, Approvals, Telegram)."""
    _ = app


@asynccontextmanager
async def register_agent_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage agent lifecycle hooks such as AsyncPostgresSaver & Telegram polling (T-004)."""
    _ = app
    yield
