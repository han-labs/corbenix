"""Authenticated Watchdog REST and Realtime WebSocket endpoints (Contract v2.0)."""

import json

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import AsyncSessionLocal, get_db
from app.core.security import require_bearer_auth, verify_token
from app.modules.watchdog.schemas import (
    WatchdogConfigSchema,
    WatchdogConfigUpdate,
    WatchdogDeleteResponse,
    WatchdogEventInput,
    WatchdogEventResponse,
    WatchdogStateSchema,
    WatchdogTestAlertRequest,
    WatchdogTestAlertResponse,
)
from app.modules.watchdog.service import SessionNotFoundError, WatchdogService
from app.modules.watchdog.ws_manager import watchdog_ws_manager

_rest_router = APIRouter(
    prefix="/api/v1/watchdog",
    tags=["watchdog"],
    dependencies=[Depends(require_bearer_auth)],
)

router = APIRouter()


@_rest_router.get("/sessions", response_model=WatchdogStateSchema)
async def list_watchdog_sessions(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WatchdogStateSchema:
    """Return tracked local agent sessions or honest Phase 2 standby status."""
    return await WatchdogService(
        session, user_id=settings.corbenix_default_user_id
    ).get_state()


@_rest_router.post("/events", response_model=WatchdogEventResponse)
async def ingest_watchdog_event(
    payload: WatchdogEventInput,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WatchdogEventResponse:
    """Ingest a local watcher session heartbeat/state event, dedup alerts, and push WS."""
    return await WatchdogService(
        session, user_id=settings.corbenix_default_user_id
    ).record_event(payload)


@_rest_router.delete("/sessions/{session_key}", response_model=WatchdogDeleteResponse)
async def dismiss_watchdog_session(
    session_key: str,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WatchdogDeleteResponse:
    """Dismiss a finished or stale watcher session by `session_key`."""
    try:
        return await WatchdogService(
            session, user_id=settings.corbenix_default_user_id
        ).delete_session(session_key)
    except SessionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@_rest_router.get("/config", response_model=WatchdogConfigSchema)
async def get_watchdog_config(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WatchdogConfigSchema:
    """Fetch per-user Watchdog monitoring and Telegram alert preferences."""
    return await WatchdogService(
        session, user_id=settings.corbenix_default_user_id
    ).get_config()


@_rest_router.put("/config", response_model=WatchdogConfigSchema)
async def update_watchdog_config(
    payload: WatchdogConfigUpdate,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WatchdogConfigSchema:
    """Save per-user Watchdog monitoring and Telegram alert preferences."""
    return await WatchdogService(
        session, user_id=settings.corbenix_default_user_id
    ).update_config(payload)


@_rest_router.post("/test-alert", response_model=WatchdogTestAlertResponse)
async def send_watchdog_test_alert(
    payload: WatchdogTestAlertRequest | None = None,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> WatchdogTestAlertResponse:
    """Preview and attempt Telegram delivery of a sample `🤖 Trạm Agent` alert."""
    return await WatchdogService(
        session, user_id=settings.corbenix_default_user_id
    ).send_test_alert(payload or WatchdogTestAlertRequest())


def _extract_ws_token(websocket: WebSocket) -> str | None:
    query_token = websocket.query_params.get("token")
    if query_token:
        return query_token.strip()
    auth_header = websocket.headers.get("authorization")
    if not auth_header:
        return None
    parts = auth_header.split(None, 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


@router.websocket("/api/v1/watchdog/ws")
async def watchdog_websocket(
    websocket: WebSocket,
    settings: Settings = Depends(get_settings),
) -> None:
    """Authenticated realtime Watchdog WebSocket pushing snapshot & live deltas."""
    token = _extract_ws_token(websocket)
    if not verify_token(token, settings.corbenix_api_token):
        await websocket.accept()
        await websocket.close(code=4401, reason="Unauthorized")
        return

    user_id = settings.corbenix_default_user_id
    async with AsyncSessionLocal() as db:
        initial_state = await WatchdogService(db, user_id=user_id).get_state()

    await watchdog_ws_manager.connect(websocket, user_id)
    try:
        await websocket.send_json(
            {
                "type": "snapshot",
                "mode": initial_state.mode,
                "sessions": [s.model_dump(mode="json") for s in initial_state.sessions],
            }
        )
        while True:
            raw_msg = await websocket.receive_text()
            stripped = raw_msg.strip()
            is_ping = stripped.lower() == "ping"
            if not is_ping and stripped.startswith("{"):
                try:
                    parsed = json.loads(stripped)
                    is_ping = isinstance(parsed, dict) and parsed.get("type") == "ping"
                except ValueError:
                    is_ping = False
            if is_ping:
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        watchdog_ws_manager.disconnect(websocket)


router.include_router(_rest_router)
