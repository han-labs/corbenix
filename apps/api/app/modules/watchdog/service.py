"""Watchdog service (Phase 2 standby read-only surface)."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.modules.watchdog.models import WatcherSession
from app.modules.watchdog.schemas import WatcherSessionSchema, WatchdogStateSchema


class WatchdogService:
    """Reads persisted watcher sessions without fabricating live activity."""

    def __init__(self, session: AsyncSession, *, user_id: uuid.UUID | None = None) -> None:
        self._session = session
        self._user_id = user_id or get_settings().corbenix_default_user_id

    async def get_state(self) -> WatchdogStateSchema:
        """Return Phase 2 standby state unless real sessions exist in DB."""
        stmt = (
            select(WatcherSession)
            .where(WatcherSession.user_id == self._user_id)
            .order_by(WatcherSession.last_heartbeat_at.desc(), WatcherSession.id)
        )
        rows = list((await self._session.execute(stmt)).scalars())
        if not rows:
            return WatchdogStateSchema(mode="phase2_standby", sessions=[])

        sessions = [
            WatcherSessionSchema(
                id=row.id,
                tool_name=row.tool_name,
                session_key=row.session_key,
                project_name=row.project_name,
                status=row.status,
                summary=row.summary,
                last_heartbeat_at=row.last_heartbeat_at,
            )
            for row in rows
        ]
        return WatchdogStateSchema(mode="active", sessions=sessions)
