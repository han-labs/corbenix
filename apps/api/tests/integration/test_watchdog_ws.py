"""Integration tests for Watchdog events REST, smart stalled sweep, and Realtime WebSocket."""

import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
import json
import uuid

from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.websockets import WebSocketDisconnect

from app import core_routers, scheduler
from app.config import Settings, get_settings
from app.core.db import engine as app_engine
from app.main import app as fastapi_app
from app.modules.watchdog.models import WatcherSession
from app.modules.watchdog.schemas import WatcherSessionSchema, WatchdogEventInput
from app.modules.watchdog.service import WatchdogService, get_watchdog_notifier, set_watchdog_notifier

TEST_TOKEN = "test-corbenix-t015-token"


@pytest.fixture
async def isolated_client(
    db_session: AsyncSession,
) -> AsyncIterator[tuple[AsyncClient, uuid.UUID, dict[str, str], Settings]]:
    """Isolated HTTPX client scoped to a disposable user_id with clean DB teardown."""
    test_user_id = uuid.uuid4()
    test_settings = Settings(
        corbenix_api_token=TEST_TOKEN,
        corbenix_default_user_id=test_user_id,
        cors_origins="http://localhost:5173",
        llm_provider="stub",
        embedding_provider="stub",
        stt_provider="stub",
        timezone="Asia/Ho_Chi_Minh",
    )
    fastapi_app.dependency_overrides[get_settings] = lambda: test_settings
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    transport = ASGITransport(app=fastapi_app)
    try:
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client, test_user_id, headers, test_settings
    finally:
        fastapi_app.dependency_overrides.clear()
        await db_session.rollback()
        await db_session.execute(delete(WatcherSession).where(WatcherSession.user_id == test_user_id))
        await db_session.commit()


async def test_watchdog_events_auth_upsert_dedup_notifier_and_delete(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T015-01: Auth, upsert, anti-spam dedup/cooldown, notifier callback, and delete 404."""
    client, test_user_id, headers, _settings = isolated_client

    # Unauthorized calls rejected
    assert (
        await client.post(
            "/api/v1/watchdog/events",
            json={"tool_name": "codex", "session_key": "s1", "status": "running"},
        )
    ).status_code == 401
    assert (await client.delete("/api/v1/watchdog/sessions/s1")).status_code == 401

    alerts_received: list[tuple[str, str]] = []

    async def capture_notifier(session: WatcherSessionSchema, text: str) -> None:
        alerts_received.append((session.session_key, text))

    prev_notifier = get_watchdog_notifier()
    set_watchdog_notifier(capture_notifier)
    try:
        # 1. `running` never notifies
        res1 = await client.post(
            "/api/v1/watchdog/events",
            json={
                "tool_name": "codex",
                "session_key": "t015-sess-1",
                "project_name": "corbenix",
                "status": "running",
                "summary": "Implementing watchdog engine",
            },
            headers=headers,
        )
        assert res1.status_code == 200
        body1 = res1.json()
        assert body1["notified"] is False
        assert body1["alert_text"] is None
        assert body1["session"]["status"] == "running"

        # 2. Transition to waiting_approval notifies once
        res2 = await client.post(
            "/api/v1/watchdog/events",
            json={
                "tool_name": "codex",
                "session_key": "t015-sess-1",
                "project_name": "corbenix",
                "status": "waiting_approval",
                "summary": "Need approval for docker compose",
            },
            headers=headers,
        )
        assert res2.status_code == 200
        assert res2.json()["notified"] is True
        assert "🤖 Trạm Agent" in res2.json()["alert_text"]
        assert "Công cụ: Codex" in res2.json()["alert_text"]
        assert len(alerts_received) == 1

        # 3. Repeated waiting_approval is deduplicated
        res3 = await client.post(
            "/api/v1/watchdog/events",
            json={
                "tool_name": "codex",
                "session_key": "t015-sess-1",
                "status": "waiting_approval",
                "summary": "Still waiting",
            },
            headers=headers,
        )
        assert res3.status_code == 200
        assert res3.json()["notified"] is False
        assert len(alerts_received) == 1

        # 4. Duplicate `error` inside 300s cooldown is suppressed
        err1 = await client.post(
            "/api/v1/watchdog/events",
            json={
                "tool_name": "codex",
                "session_key": "t015-sess-1",
                "status": "error",
                "summary": "Exit code 1",
            },
            headers=headers,
        )
        assert err1.status_code == 200
        assert err1.json()["notified"] is True
        err2 = await client.post(
            "/api/v1/watchdog/events",
            json={
                "tool_name": "codex",
                "session_key": "t015-sess-1",
                "status": "error",
                "summary": "Exit code 1 again",
            },
            headers=headers,
        )
        assert err2.status_code == 200
        assert err2.json()["notified"] is False
        assert len(alerts_received) == 2

        # 5. Dismiss session removes it from DB and subsequent DELETE returns 404
        del_res = await client.delete("/api/v1/watchdog/sessions/t015-sess-1", headers=headers)
        assert del_res.status_code == 200
        assert del_res.json() == {"deleted": True, "session_key": "t015-sess-1"}

        del_404 = await client.delete("/api/v1/watchdog/sessions/t015-sess-1", headers=headers)
        assert del_404.status_code == 404
    finally:
        set_watchdog_notifier(prev_notifier)


async def test_smart_stalled_sweep_8m_default_vs_20m_long_command(
    db_session: AsyncSession,
) -> None:
    """AC-T015-02: Mark normal session stalled after 8m; keep long build/test running at 10m."""
    test_user_id = uuid.uuid4()
    now = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
    svc = WatchdogService(db_session, user_id=test_user_id)

    try:
        await svc.record_event(
            payload=WatchdogEventInput(
                tool_name="codex",
                session_key="normal-10m",
                project_name="corbenix",
                status="running",
                summary="Editing component",
                is_long_command=False,
            ),
            now=now - timedelta(minutes=10),
            broadcast=False,
        )
        await svc.record_event(
            payload=WatchdogEventInput(
                tool_name="codex",
                session_key="long-build-10m",
                project_name="corbenix",
                status="running",
                summary="Running pytest integration suite",
                is_long_command=True,
            ),
            now=now - timedelta(minutes=10),
            broadcast=False,
        )
        await svc.record_event(
            payload=WatchdogEventInput(
                tool_name="antigravity",
                session_key="long-build-21m",
                project_name="corbenix",
                status="running",
                summary="docker build -t corbenix-api .",
                is_long_command=True,
            ),
            now=now - timedelta(minutes=21),
            broadcast=False,
        )

        transitioned = await svc.sweep_stalled_sessions(now=now, broadcast=False)
        keys = {item.session.session_key for item in transitioned}
        assert keys == {"normal-10m", "long-build-21m"}
        assert all(item.session.status == "stalled" and item.notified for item in transitioned)

        # Confirm long-build-10m remained `running`
        row = (
            await db_session.execute(
                select(WatcherSession).where(
                    WatcherSession.user_id == test_user_id,
                    WatcherSession.session_key == "long-build-10m",
                )
            )
        ).scalar_one()
        assert row.status == "running"
    finally:
        await db_session.rollback()
        await db_session.execute(delete(WatcherSession).where(WatcherSession.user_id == test_user_id))
        await db_session.commit()


def test_watchdog_websocket_auth_4401_snapshot_ping_and_live_broadcasts() -> None:
    """AC-T015-03: WS rejects invalid/missing token (4401), streams snapshot, ping->pong, deltas."""
    test_user_id = uuid.uuid4()
    test_settings = Settings(
        corbenix_api_token=TEST_TOKEN,
        corbenix_default_user_id=test_user_id,
        cors_origins="http://localhost:5173",
        llm_provider="stub",
        embedding_provider="stub",
        stt_provider="stub",
        timezone="Asia/Ho_Chi_Minh",
    )
    fastapi_app.dependency_overrides[get_settings] = lambda: test_settings
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    try:
        with TestClient(fastapi_app) as tc:
            # 1. Missing token rejected with close code 4401
            with pytest.raises(WebSocketDisconnect) as missing_exc:
                with tc.websocket_connect("/api/v1/watchdog/ws") as ws:
                    ws.receive_text()
            assert missing_exc.value.code == 4401

            # 2. Invalid token rejected with close code 4401
            with pytest.raises(WebSocketDisconnect) as bad_exc:
                with tc.websocket_connect("/api/v1/watchdog/ws?token=wrong-token") as ws:
                    ws.receive_text()
            assert bad_exc.value.code == 4401

            # 3. Valid query token receives initial snapshot + ping/pong + live update/delete
            with tc.websocket_connect(f"/api/v1/watchdog/ws?token={TEST_TOKEN}") as ws:
                snapshot = ws.receive_json()
                assert snapshot == {"type": "snapshot", "mode": "phase2_standby", "sessions": []}

                ws.send_text("ping")
                assert ws.receive_json() == {"type": "pong"}

                ws.send_text(json.dumps({"type": "ping"}))
                assert ws.receive_json() == {"type": "pong"}

                ev_res = tc.post(
                    "/api/v1/watchdog/events",
                    json={
                        "tool_name": "antigravity",
                        "session_key": "ws-live-01",
                        "project_name": "corbenix",
                        "status": "done",
                        "summary": "Finished Wave 1",
                    },
                    headers=headers,
                )
                assert ev_res.status_code == 200
                update_frame = ws.receive_json()
                assert update_frame["type"] == "session_update"
                assert update_frame["session"]["session_key"] == "ws-live-01"
                assert update_frame["session"]["status"] == "done"

                del_res = tc.delete("/api/v1/watchdog/sessions/ws-live-01", headers=headers)
                assert del_res.status_code == 200
                removed_frame = ws.receive_json()
                assert removed_frame == {"type": "session_removed", "session_key": "ws-live-01"}

            # 4. Header-based Bearer auth also connects cleanly
            with tc.websocket_connect("/api/v1/watchdog/ws", headers=headers) as ws_hdr:
                hdr_snap = ws_hdr.receive_json()
                assert hdr_snap["type"] == "snapshot"
    finally:
        fastapi_app.dependency_overrides.clear()
        asyncio.run(app_engine.dispose())


async def test_core_lifespan_registers_and_unregisters_watchdog_sweep() -> None:
    """Confirm 60s `watchdog_stalled_sweep` registers cleanly on core lifespan and stops cleanly."""
    scheduler.stop_scheduler()
    assert core_routers.WATCHDOG_SWEEP_JOB_ID not in scheduler._pending_maintenance_jobs

    async with core_routers.register_core_lifespan(fastapi_app):
        active_sched = scheduler._active_scheduler
        assert active_sched is not None
        assert active_sched.get_job(core_routers.WATCHDOG_SWEEP_JOB_ID) is not None

    assert core_routers.WATCHDOG_SWEEP_JOB_ID not in scheduler._pending_maintenance_jobs
