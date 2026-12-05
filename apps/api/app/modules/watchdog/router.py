"""Authenticated Watchdog REST endpoints (Phase 2 standby)."""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.watchdog.schemas import WatchdogStateSchema
from app.modules.watchdog.service import WatchdogService

router = APIRouter(
    prefix="/api/v1/watchdog",
    tags=["watchdog"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.get("/sessions", response_model=WatchdogStateSchema)
async def list_watchdog_sessions(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WatchdogStateSchema:
    """Return tracked agent sessions or honest Phase 2 standby status."""
    return await WatchdogService(session, user_id=settings.corbenix_default_user_id).get_state()
