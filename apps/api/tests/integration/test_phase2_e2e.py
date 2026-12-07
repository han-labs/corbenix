"""Phase 2 Wave 2 E2E integration tests: MCP <-> Watchdog <-> WS <-> Telegram & HITL gate."""

import asyncio
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
import uuid

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import NullPool, delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app import core_routers
from app.agent_routers import _report_mcp_agent_progress, _resume_approval_graph, register
from app.channels.telegram_bot import CorbenixTelegramBot
from app.config import Settings, get_settings
from app.core.db import engine as app_engine
from app.main import app as fastapi_app
from app.modules.agent_config.models import AgentConfig
from app.modules.approvals.models import PendingApproval
from app.modules.approvals.service import set_graph_resumer
from app.modules.mcp import (
    ApprovalRequiredError,
    McpClientRegistry,
    get_progress_reporter,
    set_progress_reporter,
)
from app.modules.memory.models import ContextItem
from app.modules.planning.models import Task
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.watchdog.models import WatcherSession
from app.modules.watchdog.service import get_watchdog_notifier, set_watchdog_notifier

TEST_TOKEN = "test-corbenix-t017-e2e-token"


async def _cleanup_user_rows(db_url: str, user_id: uuid.UUID) -> None:
    eng = create_async_engine(db_url, poolclass=NullPool)
    sf = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    async with sf() as session:
        for model in (
            WatcherSession,
            PendingApproval,
            ContextItem,
            Task,
            AgentConfig,
            AgentTrace,
            LlmUsageLog,
        ):
            await session.execute(delete(model).where(model.user_id == user_id))
        await session.commit()
    await eng.dispose()


async def _query_task_and_approvals(
    db_url: str, user_id: uuid.UUID, task_id: uuid.UUID
) -> tuple[Task, list[PendingApproval]]:
    eng = create_async_engine(db_url, poolclass=NullPool)
    sf = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    async with sf() as session:
        task = (
            await session.execute(
                select(Task).where(Task.id == task_id, Task.user_id == user_id)
            )
        ).scalar_one()
        approvals = list(
            (
                await session.execute(
                    select(PendingApproval).where(PendingApproval.user_id == user_id)
                )
            )
            .scalars()
        )
    await eng.dispose()
    return task, approvals


def _test_settings(user_id: uuid.UUID, **extra: object) -> Settings:
    return Settings(
        corbenix_api_token=TEST_TOKEN,
        corbenix_default_user_id=user_id,
        cors_origins="http://localhost:5173",
        llm_provider="stub",
        embedding_provider="stub",
        stt_provider="stub",
        timezone="Asia/Ho_Chi_Minh",
        **extra,  # type: ignore[arg-type]
    )


def test_e2e_mcp_progress_to_watchdog_ws_and_telegram_dedup() -> None:
    """E2E 1: MCP `report_agent_progress` -> Watchdog DB + WS delta + observe-only Telegram dedup."""
    test_user_id = uuid.uuid4()
    settings = _test_settings(test_user_id, telegram_allowed_user_id="99887766")
    fastapi_app.dependency_overrides[get_settings] = lambda: settings
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    sent_tg_messages: list[tuple[int, str, dict[str, object]]] = []

    async def fake_send_message(*, chat_id: int, text: str, **kwargs: object) -> None:
        sent_tg_messages.append((chat_id, text, kwargs))

    bot = CorbenixTelegramBot(settings=settings)
    bot._running = True
    bot._application = SimpleNamespace(bot=SimpleNamespace(send_message=fake_send_message))  # type: ignore[assignment]

    prev_reporter = get_progress_reporter()
    prev_notifier = get_watchdog_notifier()
    set_progress_reporter(_report_mcp_agent_progress)
    core_routers.set_watchdog_notifier(bot.send_watchdog_alert)

    try:
        # Stopped / unconfigured bot fails safe and never raises
        stopped_bot = CorbenixTelegramBot(settings=_test_settings(test_user_id))
        asyncio.run(stopped_bot.send_watchdog_alert(None, "Should safely no-op"))

        with TestClient(fastapi_app) as tc:
            with tc.websocket_connect(f"/api/v1/watchdog/ws?token={TEST_TOKEN}") as ws:
                snap = ws.receive_json()
                assert snap == {"type": "snapshot", "mode": "phase2_standby", "sessions": []}

                # 1. MCP `report_agent_progress` waiting_approval -> persists + pushes WS + alerts Telegram once
                rpc1 = tc.post(
                    "/api/v1/mcp",
                    json={
                        "jsonrpc": "2.0",
                        "id": 10,
                        "method": "tools/call",
                        "params": {
                            "name": "report_agent_progress",
                            "arguments": {
                                "tool_name": "codex",
                                "session_key": "e2e-mcp-sess-01",
                                "status": "waiting_approval",
                                "project_name": "corbenix",
                                "summary": "Chờ duyệt migrate database",
                            },
                        },
                    },
                    headers=headers,
                )
                assert rpc1.status_code == 200
                body1 = rpc1.json()["result"]
                assert body1["isError"] is False
                structured1 = body1["structuredContent"]
                assert structured1["mode"] == "wired"
                assert structured1["result"]["notified"] is True

                ws_frame1 = ws.receive_json()
                assert ws_frame1["type"] == "session_update"
                assert ws_frame1["session"]["session_key"] == "e2e-mcp-sess-01"
                assert ws_frame1["session"]["status"] == "waiting_approval"

                assert len(sent_tg_messages) == 1
                chat_id, alert_text, extra_kwargs = sent_tg_messages[0]
                assert chat_id == 99887766
                assert "🤖 Trạm Agent" in alert_text
                assert "Công cụ: Codex" in alert_text and "corbenix" in alert_text
                # Strictly observe-only: no inline keyboard or buttons attached
                assert "reply_markup" not in extra_kwargs

                # 2. Duplicate waiting_approval event updates WS/DB but is deduplicated for Telegram
                rpc2 = tc.post(
                    "/api/v1/mcp",
                    json={
                        "jsonrpc": "2.0",
                        "id": 11,
                        "method": "tools/call",
                        "params": {
                            "name": "report_agent_progress",
                            "arguments": {
                                "tool_name": "codex",
                                "session_key": "e2e-mcp-sess-01",
                                "status": "waiting_approval",
                                "project_name": "corbenix",
                                "summary": "Vẫn đang chờ duyệt",
                            },
                        },
                    },
                    headers=headers,
                )
                assert rpc2.status_code == 200
                assert rpc2.json()["result"]["structuredContent"]["result"]["notified"] is False
                ws_frame2 = ws.receive_json()
                assert ws_frame2["type"] == "session_update"
                assert len(sent_tg_messages) == 1

                # 3. Dismiss session via REST removes it cleanly and broadcasts `session_removed`
                del_res = tc.delete("/api/v1/watchdog/sessions/e2e-mcp-sess-01", headers=headers)
                assert del_res.status_code == 200
                ws_removed = ws.receive_json()
                assert ws_removed == {"type": "session_removed", "session_key": "e2e-mcp-sess-01"}
    finally:
        set_progress_reporter(prev_reporter)
        set_watchdog_notifier(prev_notifier)
        fastapi_app.dependency_overrides.clear()
        asyncio.run(app_engine.dispose())
        asyncio.run(_cleanup_user_rows(settings.database_url, test_user_id))


def test_e2e_mcp_propose_task_update_hitl_approval_and_resolution() -> None:
    """E2E 2: MCP `propose_task_update` creates PendingApproval only, then applies on Web approve."""
    test_user_id = uuid.uuid4()
    settings = _test_settings(test_user_id)
    fastapi_app.dependency_overrides[get_settings] = lambda: settings
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}
    set_graph_resumer(_resume_approval_graph)

    orig_due = datetime(2026, 12, 9, 10, 0, tzinfo=UTC)
    target_due = orig_due + timedelta(days=3)

    try:
        with TestClient(fastapi_app) as tc:
            created = tc.post(
                "/api/v1/tasks",
                json={
                    "title": "Kiểm thử tích hợp toàn luồng Phase 2",
                    "life_area": "work",
                    "due_at": orig_due.isoformat(),
                },
                headers=headers,
            )
            assert created.status_code == 201
            task_id = uuid.UUID(created.json()["id"])

            rpc = tc.post(
                "/api/v1/mcp",
                json={
                    "jsonrpc": "2.0",
                    "id": 20,
                    "method": "tools/call",
                    "params": {
                        "name": "propose_task_update",
                        "arguments": {
                            "action_type": "reschedule_task",
                            "target_task_id": str(task_id),
                            "due_at": target_due.isoformat(),
                            "reason": "Ưu tiên dứt điểm release notes trước",
                        },
                    },
                },
                headers=headers,
            )
            assert rpc.status_code == 200
            receipt = rpc.json()["result"]["structuredContent"]
            assert receipt["status"] == "pending_approval"
            approval_id = receipt["approval_id"]

            # Before approval: DB task MUST be unchanged; PendingApproval MUST exist
            pre_task, pre_approvals = asyncio.run(
                _query_task_and_approvals(settings.database_url, test_user_id, task_id)
            )
            assert pre_task.due_at == orig_due
            assert len(pre_approvals) == 1
            assert pre_approvals[0].status == "pending"

            # Resolve `approved` via HITL endpoint -> task due_at updated cleanly
            res = tc.post(
                f"/api/v1/approvals/{approval_id}/resolve",
                json={"decision": "approved", "source": "web"},
                headers=headers,
            )
            assert res.status_code == 200
            assert res.json()["status"] == "approved"

            post_task, post_approvals = asyncio.run(
                _query_task_and_approvals(settings.database_url, test_user_id, task_id)
            )
            assert post_task.due_at == target_due
            assert post_approvals[0].status == "approved"
    finally:
        fastapi_app.dependency_overrides.clear()
        asyncio.run(app_engine.dispose())
        asyncio.run(_cleanup_user_rows(settings.database_url, test_user_id))


async def test_e2e_mcp_search_context_and_external_permission_guard(tmp_path: Path) -> None:
    """E2E 3: `search_context` Hybrid Search grounded hits + external write blocked by PermissionPolicy."""
    test_user_id = uuid.uuid4()
    settings = _test_settings(test_user_id)
    fastapi_app.dependency_overrides[get_settings] = lambda: settings
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=fastapi_app), base_url="http://testserver"
        ) as client:
            ctx = await client.post(
                "/api/v1/context-items",
                json={
                    "title": "Quy trình Watchdog MCP Phase 2",
                    "content": "Luồng đồng bộ tiến trình Codex & Antigravity qua WebSocket.",
                    "source_url": "https://corbenix.local/docs/phase2",
                    "life_area": "personal_project",
                },
                headers=headers,
            )
            assert ctx.status_code == 201

            rpc = await client.post(
                "/api/v1/mcp",
                json={
                    "jsonrpc": "2.0",
                    "id": 30,
                    "method": "tools/call",
                    "params": {
                        "name": "search_context",
                        "arguments": {"query": "Watchdog MCP Phase 2", "limit": 5},
                    },
                },
                headers=headers,
            )
            assert rpc.status_code == 200
            res_body = rpc.json()["result"]
            assert res_body["isError"] is False
            items = res_body["structuredContent"]["items"]
            assert len(items) >= 1
            assert items[0]["source_url"] == "https://corbenix.local/docs/phase2"

        cfg = tmp_path / "ext_mcp.json"
        cfg.write_text(
            '{"servers":[{"id":"ext-guard","name":"Ext Guard","transport":"streamable_http",'
            '"url":"https://guard.local/mcp","enabled":true,"default_permission":"ask",'
            '"read_tools":["search_docs"],"write_tools":["delete_doc"],"headers_env":{}}]}',
            encoding="utf-8",
        )
        registry = McpClientRegistry(config_path=cfg)
        http_calls = 0

        def counting_transport(_req: httpx.Request) -> httpx.Response:
            nonlocal http_calls
            http_calls += 1
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": "1", "result": {"ok": True}})

        with pytest.raises(ApprovalRequiredError):
            await registry.call_external_tool(
                "ext-guard",
                "delete_doc",
                {"doc": "readme"},
                transport=httpx.MockTransport(counting_transport),
            )
        assert http_calls == 0

        # Also verify `agent_routers.register` binds progress reporter cleanly
        probe_app = FastAPI()
        prev_rep = get_progress_reporter()
        try:
            register(probe_app)
            assert get_progress_reporter() is _report_mcp_agent_progress
        finally:
            set_progress_reporter(prev_rep)
    finally:
        fastapi_app.dependency_overrides.clear()
        await app_engine.dispose()
        await _cleanup_user_rows(settings.database_url, test_user_id)
