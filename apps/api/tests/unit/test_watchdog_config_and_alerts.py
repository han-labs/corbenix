"""Unit & integration tests for T-029 (Contract v3.4):
- `watchdog_configs` schema, REST `GET/PUT /api/v1/watchdog/config`, `POST /api/v1/watchdog/test-alert`
- Watchdog preference enforcement (`telegram_alerts_enabled`, `watch_codex`, `watch_antigravity`,
  per-status toggles, stall thresholds, cooldown)
- Mobile-friendly emoji Telegram notifications (`📋`, `🛡️`, `🤖`)
- Additive `success_count` & `success_rate_pct` in Telemetry `/summary` and `/ai-surfaces`
"""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
import uuid

from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.channels.telegram_bot import CorbenixTelegramBot, format_liod_telegram_reply
from app.config import Settings, get_settings
from app.core.telemetry import LLMCallRecord
from app.main import app as fastapi_app
from app.modules.agent_config.models import AgentConfig
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.telemetry.service import TelemetryService
from app.modules.watchdog.models import WatchdogConfig, WatcherSession
from app.modules.watchdog.schemas import WatchdogEventInput
from app.modules.watchdog.service import (
    WatchdogService,
    format_alert_text,
    get_watchdog_notifier,
    set_watchdog_notifier,
)

TEST_TOKEN = "test-corbenix-t029-token"


@pytest.fixture
async def isolated_env(
    db_session: AsyncSession,
) -> AsyncIterator[tuple[AsyncClient, uuid.UUID, dict[str, str], Settings]]:
    """Isolated ASGI test client + settings bound strictly to a fresh `uuid.uuid4()` user."""
    uid = uuid.uuid4()
    test_settings = Settings(
        corbenix_api_token=TEST_TOKEN,
        corbenix_default_user_id=uid,
        cors_origins="http://localhost:5173",
        llm_provider="stub",
        embedding_provider="stub",
        stt_provider="stub",
        timezone="Asia/Ho_Chi_Minh",
        telegram_bot_token="",
        telegram_allowed_user_id="",
        telegram_allowed_chat_id="",
    )
    fastapi_app.dependency_overrides[get_settings] = lambda: test_settings
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    transport = ASGITransport(app=fastapi_app)
    try:
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client, uid, headers, test_settings
    finally:
        fastapi_app.dependency_overrides.clear()
        await db_session.rollback()
        for model in (
            WatchdogConfig,
            WatcherSession,
            AgentConfig,
            AgentTrace,
            LlmUsageLog,
        ):
            await db_session.execute(delete(model).where(model.user_id == uid))
        await db_session.commit()


# ------------------------------------------------------------------ 1. Watchdog Config REST & Validation


async def test_watchdog_config_crud_defaults_validation_and_persistence(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """`GET/PUT /api/v1/watchdog/config` requires auth, returns non-mutating defaults, validates bounds, and persists updates."""
    client, uid, headers, _settings = isolated_env

    # Auth gate
    assert (await client.get("/api/v1/watchdog/config")).status_code == 401
    assert (await client.put("/api/v1/watchdog/config", json={"watch_codex": False})).status_code == 401
    assert (await client.post("/api/v1/watchdog/test-alert", json={"tool_name": "codex"})).status_code == 401

    # Initial GET returns defaults without creating a DB row
    get_res = await client.get("/api/v1/watchdog/config", headers=headers)
    assert get_res.status_code == 200
    body = get_res.json()
    assert body["telegram_alerts_enabled"] is True
    assert body["watch_codex"] is True
    assert body["watch_antigravity"] is True
    assert body["stall_minutes"] == 8
    assert body["long_command_stall_minutes"] == 20
    assert body["cooldown_seconds"] == 300
    assert (
        await db_session.execute(select(WatchdogConfig).where(WatchdogConfig.user_id == uid))
    ).scalar_one_or_none() is None

    # Bounds validation (422)
    for bad_payload in (
        {"stall_minutes": 1},
        {"stall_minutes": 61},
        {"long_command_stall_minutes": 4},
        {"long_command_stall_minutes": 121},
        {"cooldown_seconds": 29},
        {"cooldown_seconds": 3601},
    ):
        assert (
            await client.put("/api/v1/watchdog/config", json=bad_payload, headers=headers)
        ).status_code == 422

    # PUT upserts partial fields cleanly
    put_res = await client.put(
        "/api/v1/watchdog/config",
        json={
            "watch_codex": True,
            "watch_antigravity": False,
            "notify_done": False,
            "stall_minutes": 5,
            "long_command_stall_minutes": 30,
            "cooldown_seconds": 120,
        },
        headers=headers,
    )
    assert put_res.status_code == 200
    updated = put_res.json()
    assert updated["watch_codex"] is True
    assert updated["watch_antigravity"] is False
    assert updated["notify_done"] is False
    assert updated["notify_waiting_approval"] is True
    assert updated["stall_minutes"] == 5
    assert updated["long_command_stall_minutes"] == 30
    assert updated["cooldown_seconds"] == 120
    assert updated["updated_at"] is not None

    # Re-GET reads persisted values
    reread = (await client.get("/api/v1/watchdog/config", headers=headers)).json()
    assert reread["watch_antigravity"] is False
    assert reread["notify_done"] is False
    assert reread["stall_minutes"] == 5


# ------------------------------------------------------------------ 2. Watchdog Service Enforcement & Test Alert


async def test_watchdog_service_enforces_config_toggles_and_thresholds(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """WatchdogService respects master toggle, tool toggles, status toggles, and DB stall thresholds."""
    client, uid, headers, _settings = isolated_env
    delivered: list[str] = []
    prev_notifier = get_watchdog_notifier()

    async def capture_notifier(_sess: object, text: str) -> bool:
        delivered.append(text)
        return True

    set_watchdog_notifier(capture_notifier)
    svc = WatchdogService(db_session, user_id=uid)
    t0 = datetime(2026, 12, 7, 9, 0, tzinfo=UTC)

    try:
        # 1. Disable Antigravity + `done`; keep Codex + `waiting_approval`
        await client.put(
            "/api/v1/watchdog/config",
            json={
                "watch_codex": True,
                "watch_antigravity": False,
                "notify_done": False,
                "notify_waiting_approval": True,
                "notify_error": True,
                "notify_stalled": True,
                "stall_minutes": 3,
                "long_command_stall_minutes": 15,
                "cooldown_seconds": 60,
            },
            headers=headers,
        )

        # Codex `done` blocked by `notify_done=False` (and `last_notified_status` stays unset)
        ev_done = await svc.record_event(
            WatchdogEventInput(
                tool_name="codex",
                session_key="s-codex-1",
                project_name="Corbenix",
                status="done",
                summary="Chạy xong pytest",
            ),
            now=t0,
            broadcast=False,
        )
        assert ev_done.notified is False
        assert delivered == []

        # Re-enabling `notify_done=True` allows next `done` event cleanly (was not poisoned!)
        await client.put("/api/v1/watchdog/config", json={"notify_done": True}, headers=headers)
        ev_done_2 = await svc.record_event(
            WatchdogEventInput(
                tool_name="codex",
                session_key="s-codex-1",
                project_name="Corbenix",
                status="done",
                summary="Chạy xong pytest",
            ),
            now=t0 + timedelta(seconds=10),
            broadcast=False,
        )
        assert ev_done_2.notified is True
        assert ev_done_2.alert_text is not None
        assert "🤖 Trạm Agent · Hoàn tất" in ev_done_2.alert_text
        assert "Công cụ: Codex · Corbenix" in ev_done_2.alert_text

        # Antigravity blocked by `watch_antigravity=False`
        ev_ag = await svc.record_event(
            WatchdogEventInput(
                tool_name="antigravity",
                session_key="s-ag-1",
                project_name="Corbenix",
                status="waiting_approval",
                summary="Chờ duyệt sửa API",
            ),
            now=t0 + timedelta(seconds=20),
            broadcast=False,
        )
        assert ev_ag.notified is False

        # Re-enable Antigravity -> alert allowed and shows Antigravity label
        await client.put("/api/v1/watchdog/config", json={"watch_antigravity": True}, headers=headers)
        ev_ag_ok = await svc.record_event(
            WatchdogEventInput(
                tool_name="antigravity",
                session_key="s-ag-1",
                project_name="Corbenix",
                status="waiting_approval",
                summary="Chờ duyệt sửa API",
            ),
            now=t0 + timedelta(seconds=30),
            broadcast=False,
        )
        assert ev_ag_ok.notified is True
        assert ev_ag_ok.alert_text is not None
        assert "🤖 Trạm Agent · Chờ duyệt quyền" in ev_ag_ok.alert_text
        assert "Công cụ: Antigravity · Corbenix" in ev_ag_ok.alert_text

        # Custom DB stall threshold (3 minutes = 180s) triggers sweep at +4m without kwargs
        await svc.record_event(
            WatchdogEventInput(
                tool_name="codex",
                session_key="s-stall-1",
                project_name="Corbenix",
                status="running",
                summary="Đang sửa file",
            ),
            now=t0,
            broadcast=False,
        )
        swept = await svc.sweep_stalled_sessions(
            now=t0 + timedelta(minutes=4),
            all_users=False,
            broadcast=False,
        )
        assert len(swept) == 1
        assert swept[0].notified is True
        assert "🤖 Trạm Agent · Nghi tạm dừng" in (swept[0].alert_text or "")

        # Master kill switch `telegram_alerts_enabled=False` blocks all Telegram alerts
        count_before = len(delivered)
        await client.put(
            "/api/v1/watchdog/config",
            json={"telegram_alerts_enabled": False},
            headers=headers,
        )
        ev_err = await svc.record_event(
            WatchdogEventInput(
                tool_name="codex",
                session_key="s-codex-err",
                status="error",
                summary="Build fail",
            ),
            now=t0 + timedelta(minutes=5),
            broadcast=False,
        )
        assert ev_err.notified is False
        assert len(delivered) == count_before
    finally:
        set_watchdog_notifier(prev_notifier)


async def test_watchdog_test_alert_endpoint_delivery_and_offline_preview(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """`POST /api/v1/watchdog/test-alert` returns honest delivered status and formatted `🤖 Trạm Agent` preview."""
    client, _uid, headers, settings = isolated_env
    prev_notifier = get_watchdog_notifier()
    try:
        # 1. No notifier registered -> ok=True, delivered=False, clean preview
        set_watchdog_notifier(None)
        res_off = await client.post(
            "/api/v1/watchdog/test-alert",
            json={"tool_name": "antigravity"},
            headers=headers,
        )
        assert res_off.status_code == 200
        body_off = res_off.json()
        assert body_off["ok"] is True
        assert body_off["delivered"] is False
        assert "🤖 Trạm Agent · Chờ duyệt quyền" in body_off["preview_text"]
        assert "Công cụ: Antigravity" in body_off["preview_text"]

        # 2. Live mock Telegram bot without paired chat_id -> delivered=False
        no_chat_bot = CorbenixTelegramBot(settings=settings)
        no_chat_bot._running = True
        no_chat_bot._application = SimpleNamespace(bot=SimpleNamespace(send_message=lambda **_kw: None))  # type: ignore[assignment]
        set_watchdog_notifier(no_chat_bot.send_watchdog_alert)
        res_no_chat = await client.post(
            "/api/v1/watchdog/test-alert",
            json={"tool_name": "codex"},
            headers=headers,
        )
        assert res_no_chat.status_code == 200
        assert res_no_chat.json()["delivered"] is False

        # 3. Paired fake Telegram bot -> delivered=True + actual send_message payload matches
        sent: list[tuple[int | str, str]] = []

        async def fake_tg_send(chat_id: int | str, text: str) -> None:
            sent.append((chat_id, text))

        paired_settings = settings.model_copy(update={"telegram_allowed_chat_id": "88990011"})
        paired_bot = CorbenixTelegramBot(settings=paired_settings)
        paired_bot._running = True
        paired_bot._application = SimpleNamespace(bot=SimpleNamespace(send_message=fake_tg_send))  # type: ignore[assignment]
        set_watchdog_notifier(paired_bot.send_watchdog_alert)

        res_ok = await client.post(
            "/api/v1/watchdog/test-alert",
            json={"tool_name": "codex"},
            headers=headers,
        )
        assert res_ok.status_code == 200
        body_ok = res_ok.json()
        assert body_ok["ok"] is True and body_ok["delivered"] is True
        assert len(sent) == 1 and str(sent[0][0]) == "88990011"
        assert "Công cụ: Codex · Corbenix" in sent[0][1]
    finally:
        set_watchdog_notifier(prev_notifier)


# ------------------------------------------------------------------ 3. All 3 Telegram Emoji Formats


async def test_all_three_telegram_emoji_tags_consistent() -> None:
    """Verify `📋` (Bảng việc), `🛡️` (Liod), and `🤖` (Trạm Agent) formats across all notification triggers."""
    sent_payloads: list[dict[str, object]] = []

    async def fake_send_message(**kwargs: object) -> None:
        sent_payloads.append(kwargs)

    bot = CorbenixTelegramBot(settings=Settings(telegram_allowed_chat_id="55443322"))
    bot._running = True
    bot._application = SimpleNamespace(bot=SimpleNamespace(send_message=fake_send_message))  # type: ignore[assignment]

    # 📋 Workboard approval prompt
    approval = PendingApprovalSchema(
        id=uuid.uuid4(),
        thread_id="liod-1",
        action_type="reschedule_task",
        target_task_id=uuid.uuid4(),
        proposed_payload={"due_at": "2026-12-08T17:00:00+07:00"},
        summary_text="Liod đề xuất dời hạn 'Nộp báo cáo NCKH' sang ngày mai",
        status="pending",
        expires_at=datetime.now(UTC) + timedelta(hours=24),
        created_at=datetime.now(UTC),
    )
    await bot.send_approval_prompt(approval)
    assert str(sent_payloads[-1]["text"]).startswith("📋 Bảng việc · Cần duyệt (Dời hạn công việc)")
    assert sent_payloads[-1].get("reply_markup") is not None

    # 🛡️ Liod relay note & reply helpers (never duplicate 🛡️)
    await bot.send_rhythm_message("relay", "Kiểm tra lại deadline tuần này nhé")
    assert str(sent_payloads[-1]["text"]).startswith("🛡️ Liod · Ghi chú\nKiểm tra lại")
    assert format_liod_telegram_reply("🛡️ Liod đã sẵn sàng") == "🛡️ Liod đã sẵn sàng"
    assert format_liod_telegram_reply("Đã tạo 3 đầu việc mới") == "🛡️ Liod\nĐã tạo 3 đầu việc mới"

    # 🤖 Trạm Agent (Codex / Antigravity / fallback)
    codex_msg = format_alert_text("codex", "Corbenix", "error", "Lint failed")
    ag_msg = format_alert_text("antigravity", None, "done", None)
    assert codex_msg == "🤖 Trạm Agent · Gặp lỗi\nCông cụ: Codex · Corbenix\nLint failed"
    assert ag_msg == "🤖 Trạm Agent · Hoàn tất\nCông cụ: Antigravity · dự án cục bộ"


# ------------------------------------------------------------------ 4. Additive Telemetry Success Metrics


async def test_telemetry_summary_and_ai_surfaces_success_rate_metrics(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """`GET /telemetry/summary` & `/ai-surfaces` return accurate additive `success_count` & `success_rate_pct` alongside preserved IDs."""
    client, uid, headers, _settings = isolated_env

    # Zero-trace baseline -> 0 count and 0.0 rate (no divide-by-zero / fake 100%)
    empty_sum = (await client.get("/api/v1/telemetry/summary", headers=headers)).json()
    assert empty_sum["total_traces"] == 0
    assert empty_sum["success_count"] == 0
    assert empty_sum["success_rate_pct"] == 0.0

    telemetry = TelemetryService(db_session, user_id=uid, timezone="Asia/Ho_Chi_Minh")
    samples = [
        # 2 ok + 1 error on liod_chat -> 3 calls, 2 ok, 66.7%
        LLMCallRecord("tr-l1", "sp-l1", None, "liod_agent", "plan_step_0", "gemini", "gemini-2.5-flash", 100, 30, 20, Decimal("0.001"), "ok"),
        LLMCallRecord("tr-l2", "sp-l2", None, "liod_agent", "plan_step_0", "gemini", "gemini-2.5-flash", 150, 40, 25, Decimal("0.002"), "ok"),
        LLMCallRecord("tr-l3", "sp-l3", None, "liod_agent", "plan_step_0", "gemini", "gemini-2.5-flash", 200, 0, 0, Decimal("0.0"), "error"),
        # 1 ok on voice_stt -> 1 call, 1 ok, 100.0%
        LLMCallRecord("tr-v1", "sp-v1", None, "inbox", "transcribe_audio", "groq", "whisper-large-v3", 300, 10, 0, Decimal("0.001"), "ok"),
    ]
    for rec in samples:
        await telemetry.record_llm_call(rec)
    await db_session.commit()

    summary = (await client.get("/api/v1/telemetry/summary", headers=headers)).json()
    assert summary["total_traces"] == 4
    assert summary["error_count"] == 1
    assert summary["success_count"] == 3
    assert summary["success_rate_pct"] == 75.0

    surf_res = await client.get("/api/v1/telemetry/ai-surfaces", headers=headers)
    assert surf_res.status_code == 200
    surfaces = surf_res.json()["surfaces"]
    assert [s["id"] for s in surfaces] == [
        "quick_capture",
        "voice_stt",
        "semantic_search",
        "digest_curator",
        "daily_rhythm",
        "sandbox_agent",
        "liod_chat",
    ]
    by_id = {s["id"]: s for s in surfaces}
    assert by_id["liod_chat"]["calls_this_month"] == 3
    assert by_id["liod_chat"]["error_count"] == 1
    assert by_id["liod_chat"]["success_count"] == 2
    assert by_id["liod_chat"]["success_rate_pct"] == 66.7
    assert by_id["voice_stt"]["success_count"] == 1
    assert by_id["voice_stt"]["success_rate_pct"] == 100.0
    assert by_id["digest_curator"]["success_count"] == 0
    assert by_id["digest_curator"]["success_rate_pct"] == 0.0
