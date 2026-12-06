"""Realtime asyncio WebSocket connection manager for Watchdog sessions."""

from collections.abc import Iterable
import logging
from typing import Any
import uuid

from fastapi import WebSocket

from app.modules.watchdog.schemas import WatcherSessionSchema

logger = logging.getLogger(__name__)


class WatchdogWsManager:
    """Tracks authenticated WebSocket clients per user and pushes live session updates."""

    def __init__(self) -> None:
        self._connections: dict[WebSocket, uuid.UUID] = {}

    async def connect(self, websocket: WebSocket, user_id: uuid.UUID) -> None:
        """Accept an already-authenticated WebSocket and register it for broadcasts."""
        await websocket.accept()
        self._connections[websocket] = user_id

    def disconnect(self, websocket: WebSocket) -> None:
        """Unregister a closed or broken WebSocket connection."""
        self._connections.pop(websocket, None)

    def active_count(self, user_id: uuid.UUID | None = None) -> int:
        """Return currently connected socket count (optionally scoped by user_id)."""
        if user_id is None:
            return len(self._connections)
        return sum(1 for uid in self._connections.values() if uid == user_id)

    async def broadcast_json(self, user_id: uuid.UUID, payload: dict[str, Any]) -> None:
        """Broadcast JSON frame to every active client matching `user_id`, pruning dead sockets."""
        targets: list[WebSocket] = [
            ws for ws, uid in list(self._connections.items()) if uid == user_id
        ]
        if not targets:
            return

        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                logger.debug("Pruning disconnected Watchdog WebSocket client", exc_info=True)
                stale.append(ws)

        self._prune_stale(stale)

    def _prune_stale(self, sockets: Iterable[WebSocket]) -> None:
        for ws in sockets:
            self._connections.pop(ws, None)

    async def broadcast_session_update(
        self, user_id: uuid.UUID, session: WatcherSessionSchema
    ) -> None:
        """Push a live session upsert/transition frame to connected subscribers."""
        await self.broadcast_json(
            user_id,
            {
                "type": "session_update",
                "session": session.model_dump(mode="json"),
            },
        )

    async def broadcast_session_removed(self, user_id: uuid.UUID, session_key: str) -> None:
        """Push a session dismissal/removal event to connected subscribers."""
        await self.broadcast_json(
            user_id,
            {
                "type": "session_removed",
                "session_key": session_key,
            },
        )


watchdog_ws_manager = WatchdogWsManager()
