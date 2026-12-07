"""Integration tests for T-012 (Wave 6 Contract v1.3): Telegram config, Tool Integrations, AI Surfaces."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
import uuid

import httpx
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.telemetry import LLMCallRecord
from app.main import app as fastapi_app
from app.modules.agent_config import schemas as agent_cfg_schemas
from app.modules.agent_config.models import AgentConfig
from app.modules.agent_config.service import AgentConfigService
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.telemetry.service import TelemetryService

TEST_TOKEN = "test-corbenix-t012-token"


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
        telegram_bot_token="",
        telegram_allowed_user_id="",
        telegram_allowed_chat_id="",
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
        for model in (AgentConfig, AgentTrace, LlmUsageLog):
            await db_session.execute(delete(model).where(model.user_id == test_user_id))
        await db_session.commit()


# ------------------------------------------------------------------ AC-T012-02


async def test_agent_config_telegram_and_tool_integrations_crud_and_masking(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T012-02: Telegram secret masking/preserve/clear, .env seed, 5 default integrations + WBR-01."""
    client, user_id, headers, _base_settings = isolated_client

    # Default GET auto-seeds 5 tool integrations even with no Telegram env configured
    res_init = await client.get("/api/v1/agent-config", headers=headers)
    assert res_init.status_code == 200
    body_init = res_init.json()
    assert body_init["telegram_enabled"] is False
    assert body_init["has_telegram_bot_token"] is False
    assert body_init["telegram_bot_token_masked"] is None
    assert body_init["telegram_chat_id"] is None
    assert [it["id"] for it in body_init["tool_integrations"]] == [
        "inbox_capture",
        "voice_stt",
        "digest_curator",
        "daily_rhythm",
        "mcp_tools",
    ]

    # WBR-01 rejects unsafe URL inside tool_integrations[].endpoint_url
    bad_url = await client.put(
        "/api/v1/agent-config",
        json={
            "tool_integrations": [
                {
                    "id": "mcp_tools",
                    "name": "MCP",
                    "category": "tool",
                    "description": "XSS test",
                    "enabled": True,
                    "phase_status": "phase2_ready",
                    "endpoint_url": "javascript:alert(1)",
                }
            ]
        },
        headers=headers,
    )
    assert bad_url.status_code == 422

    # Save Telegram token, chat ID, and update integration toggles
    raw_tg_token = "987654321:AAFakeTelegramSecretTokenXYZ"
    updated_integrations = list(body_init["tool_integrations"])
    for item in updated_integrations:
        if item["id"] == "digest_curator":
            item["enabled"] = False
        if item["id"] == "mcp_tools":
            item["endpoint_url"] = "https://mcp.local.corbenix/sse"

    put_res = await client.put(
        "/api/v1/agent-config",
        json={
            "telegram_enabled": True,
            "telegram_bot_token": raw_tg_token,
            "telegram_chat_id": "1029384756",
            "tool_integrations": updated_integrations,
        },
        headers=headers,
    )
    assert put_res.status_code == 200
    put_body = put_res.json()
    assert put_body["telegram_enabled"] is True
    assert put_body["has_telegram_bot_token"] is True
    assert put_body["telegram_bot_token_masked"] is not None
    assert raw_tg_token not in put_body["telegram_bot_token_masked"]
    assert put_body["telegram_chat_id"] == "1029384756"
    dg_item = next(x for x in put_body["tool_integrations"] if x["id"] == "digest_curator")
    mcp_item = next(x for x in put_body["tool_integrations"] if x["id"] == "mcp_tools")
    assert dg_item["enabled"] is False
    assert mcp_item["endpoint_url"] == "https://mcp.local.corbenix/sse"

    # Passing null / omitting telegram_bot_token preserves the encrypted secret
    preserve_res = await client.put(
        "/api/v1/agent-config",
        json={"telegram_bot_token": None, "telegram_chat_id": "555666"},
        headers=headers,
    )
    assert preserve_res.status_code == 200
    assert preserve_res.json()["has_telegram_bot_token"] is True
    assert preserve_res.json()["telegram_chat_id"] == "555666"

    # Passing empty string clears telegram_bot_token cleanly
    clear_res = await client.put(
        "/api/v1/agent-config",
        json={"telegram_bot_token": "", "telegram_chat_id": ""},
        headers=headers,
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["has_telegram_bot_token"] is False
    assert clear_res.json()["telegram_bot_token_masked"] is None
    assert clear_res.json()["telegram_chat_id"] is None

    # Verify fresh seeding picks up TELEGRAM_BOT_TOKEN & TELEGRAM_ALLOWED_CHAT_ID from Settings
    env_user_id = uuid.uuid4()
    env_settings = Settings(
        corbenix_api_token=TEST_TOKEN,
        corbenix_default_user_id=env_user_id,
        telegram_bot_token="111222:EnvSeededBotSecret999",
        telegram_allowed_chat_id="888777",
    )
    try:
        env_svc = AgentConfigService(db_session, settings=env_settings, user_id=env_user_id)
        seeded_cfg = await env_svc.get_config()
        assert seeded_cfg.telegram_enabled is True
        assert seeded_cfg.has_telegram_bot_token is True
        assert seeded_cfg.telegram_chat_id == "888777"
        assert len(seeded_cfg.tool_integrations) == 5
    finally:
        await db_session.execute(delete(AgentConfig).where(AgentConfig.user_id == env_user_id))
        await db_session.commit()


# ------------------------------------------------------------------ AC-T012-03


async def test_telegram_connection_test_missing_ok_and_no_secret_leak(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T012-03: /test-telegram checks auth, missing token, getMe success, and redacts raw token."""
    client, user_id, headers, settings = isolated_client

    # Unauthenticated rejected
    assert (
        await client.post("/api/v1/agent-config/test-telegram", json={})
    ).status_code == 401

    # Missing token returns clean Vietnamese failure message
    miss_res = await client.post("/api/v1/agent-config/test-telegram", json={}, headers=headers)
    assert miss_res.status_code == 200
    miss_body = miss_res.json()
    assert miss_body["ok"] is False
    assert miss_body["bot_username"] is None
    assert "Chưa có Telegram Bot Token" in miss_body["message"]

    # Save an encrypted token and verify mocked `getMe` uses stored token cleanly
    secret_token = "555444333:AAStoredTelegramBotSecretXYZ"
    await client.put(
        "/api/v1/agent-config",
        json={"telegram_bot_token": secret_token},
        headers=headers,
    )

    def ok_transport(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "api.telegram.org"
        assert request.url.path == f"/bot{secret_token}/getMe"
        return httpx.Response(
            200,
            json={"ok": True, "result": {"id": 42, "is_bot": True, "username": "CorbenixBot"}},
        )

    svc = AgentConfigService(db_session, settings=settings, user_id=user_id)
    ok_res = await svc.test_telegram(
        agent_cfg_schemas.TelegramTestRequest(),
        transport=httpx.MockTransport(ok_transport),
    )
    assert ok_res.ok is True
    assert ok_res.bot_username == "CorbenixBot"
    assert secret_token not in ok_res.message

    # Mocked failure echoing secret token MUST redact raw secret token in error output
    explicit_secret = "999888777:AADirtyEchoSecretTokenABC"

    def echo_err_transport(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            401,
            json={
                "ok": False,
                "description": f"Unauthorized for bot {explicit_secret}",
            },
        )

    err_res = await svc.test_telegram(
        agent_cfg_schemas.TelegramTestRequest(bot_token=explicit_secret),
        transport=httpx.MockTransport(echo_err_transport),
    )
    assert err_res.ok is False
    assert err_res.bot_username is None
    assert explicit_secret not in err_res.message
    assert "401" in err_res.message

    def network_err_transport(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"Failed connecting to {request.url}", request=request)

    net_res = await svc.test_telegram(
        agent_cfg_schemas.TelegramTestRequest(bot_token=explicit_secret),
        transport=httpx.MockTransport(network_err_transport),
    )
    assert net_res.ok is False
    assert explicit_secret not in net_res.message


# ------------------------------------------------------------------ AC-T012-04


async def test_telemetry_ai_surfaces_reflects_config_and_real_monthly_traces(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T012-04: GET /api/v1/telemetry/ai-surfaces maps 6 real surfaces & live monthly aggregates."""
    client, user_id, headers, _settings = isolated_client

    # Auth & month validation
    assert (await client.get("/api/v1/telemetry/ai-surfaces")).status_code == 401
    assert (
        await client.get("/api/v1/telemetry/ai-surfaces?month=2026-99", headers=headers)
    ).status_code == 422

    telemetry = TelemetryService(db_session, user_id=user_id, timezone="Asia/Ho_Chi_Minh")
    same_qc_trace = "tr-qc-01"
    records = [
        # 2 spans under same quick_capture trace_id -> cost must not be double-counted!
        LLMCallRecord(
            trace_id=same_qc_trace,
            span_id="sp-qc-1",
            parent_span_id=None,
            graph_name="inbox",
            node_name="extract",
            provider="gemini",
            model="gemini-2.5-flash",
            latency_ms=100,
            tokens_in=50,
            tokens_out=20,
            estimated_cost_usd=Decimal("0.001000"),
            status="ok",
        ),
        LLMCallRecord(
            trace_id=same_qc_trace,
            span_id="sp-qc-2",
            parent_span_id="sp-qc-1",
            graph_name="inbox",
            node_name="repair",
            provider="gemini",
            model="gemini-2.5-flash",
            latency_ms=200,
            tokens_in=40,
            tokens_out=10,
            estimated_cost_usd=Decimal("0.000500"),
            status="error",
        ),
        LLMCallRecord(
            trace_id="tr-stt-1",
            span_id="sp-stt-1",
            parent_span_id=None,
            graph_name="inbox",
            node_name="transcribe_audio",
            provider="groq",
            model="whisper-large-v3",
            latency_ms=320,
            tokens_in=0,
            tokens_out=0,
            estimated_cost_usd=Decimal("0.002000"),
            status="ok",
        ),
        LLMCallRecord(
            trace_id="tr-mem-1",
            span_id="sp-mem-1",
            parent_span_id=None,
            graph_name="memory",
            node_name="embed_query",
            provider="stub",
            model="stub-768d",
            latency_ms=12,
            tokens_in=15,
            tokens_out=0,
            estimated_cost_usd=Decimal("0.000000"),
            status="ok",
        ),
        LLMCallRecord(
            trace_id="tr-sb-1",
            span_id="sp-sb-1",
            parent_span_id=None,
            graph_name="sandbox",
            node_name="sandbox_test",
            provider="gemini",
            model="gemini-2.5-flash",
            latency_ms=80,
            tokens_in=20,
            tokens_out=12,
            estimated_cost_usd=Decimal("0.000300"),
            status="ok",
        ),
    ]
    for rec in records:
        await telemetry.record_llm_call(rec)
    await db_session.commit()

    # Align timestamps cleanly within current VN month
    now_utc = datetime.now(UTC)
    target_month = now_utc.strftime("%Y-%m")

    # Configure active Gemini + Telegram + turn off digest_curator integration
    seed_cfg = (await client.get("/api/v1/agent-config", headers=headers)).json()
    toggled = [
        {**item, "enabled": False} if item["id"] == "digest_curator" else item
        for item in seed_cfg["tool_integrations"]
    ]
    await client.put(
        "/api/v1/agent-config",
        json={
            "primary_provider": "gemini",
            "primary_model": "gemini-2.5-flash",
            "primary_api_key": "k-gem-live",
            "telegram_enabled": True,
            "telegram_bot_token": "777666:AATgActiveToken",
            "telegram_chat_id": "424242",
            "tool_integrations": toggled,
            "backup_providers": [
                {
                    "id": "bk-1",
                    "provider": "openrouter",
                    "model": "google/gemini-2.0-flash-001",
                    "api_key": "k-or-backup",
                    "enabled": True,
                    "priority": 1,
                }
            ],
        },
        headers=headers,
    )

    surf_res = await client.get(
        f"/api/v1/telemetry/ai-surfaces?month={target_month}", headers=headers
    )
    assert surf_res.status_code == 200
    surf_body = surf_res.json()
    assert surf_body["month"] == target_month
    by_id = {s["id"]: s for s in surf_body["surfaces"]}
    assert set(by_id.keys()) == {
        "quick_capture",
        "voice_stt",
        "semantic_search",
        "digest_curator",
        "daily_rhythm",
        "sandbox_agent",
        "liod_chat",
    }

    qc = by_id["quick_capture"]
    assert qc["status"] == "active"
    assert qc["backup_count"] == 1
    assert qc["calls_this_month"] == 2
    assert qc["error_count"] == 1
    assert qc["avg_latency_ms"] == 150.0
    assert qc["cost_usd"] == pytest.approx(0.0015, abs=1e-6)

    assert by_id["voice_stt"]["status"] == "standby"
    assert by_id["voice_stt"]["calls_this_month"] == 1
    assert by_id["voice_stt"]["cost_usd"] == pytest.approx(0.002, abs=1e-6)

    assert by_id["semantic_search"]["calls_this_month"] == 1
    assert by_id["digest_curator"]["status"] == "disabled"
    assert by_id["digest_curator"]["enabled"] is False
    assert by_id["digest_curator"]["calls_this_month"] == 0

    dr = by_id["daily_rhythm"]
    assert dr["provider"] == "telegram"
    assert dr["model"] == "424242"
    assert dr["status"] == "active"

    sb = by_id["sandbox_agent"]
    assert sb["status"] == "active"
    assert sb["calls_this_month"] == 1
    assert sb["cost_usd"] == pytest.approx(0.0003, abs=1e-6)
