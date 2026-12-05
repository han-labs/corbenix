"""Integration tests for T-008: Trello in_progress status, Agent Config + failover, trace tokens, WBR-01."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
import json
import uuid

import httpx
from httpx import ASGITransport, AsyncClient
import pytest
from pydantic import ValidationError
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import LLMRouter
from app.core.telemetry import TraceContext
from app.main import app as fastapi_app
from app.modules.agent_config import schemas as agent_cfg_schemas
from app.modules.agent_config.models import AgentConfig
from app.modules.agent_config.service import AgentConfigService
from app.modules.inbox.schemas import ExtractedContextItem
from app.modules.memory.models import ContextItem
from app.modules.planning.models import Task
from app.modules.planning.service import FirstStepDraft
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.telemetry.service import TelemetryService

TEST_TOKEN = "test-corbenix-t008-token"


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
        for model in (AgentConfig, ContextItem, Task, AgentTrace, LlmUsageLog):
            await db_session.execute(delete(model).where(model.user_id == test_user_id))
        await db_session.commit()


# ------------------------------------------------------------------ AC-T008-01


async def test_trello_in_progress_status_and_done_clears_pin(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T008-01: `in_progress` creates, ranks in active dashboard/alerts, transitions & clears pin on `done`."""
    client, user_id, headers, _settings = isolated_client

    # Reject invalid status
    bad = await client.post(
        "/api/v1/tasks",
        json={"title": "Invalid status", "life_area": "work", "status": "blocked"},
        headers=headers,
    )
    assert bad.status_code == 422

    # Create task directly in `in_progress` + pinned
    created = await client.post(
        "/api/v1/tasks",
        json={
            "title": "Đang kéo thả trên bảng Trello",
            "life_area": "personal_project",
            "status": "in_progress",
            "tier1_pinned": True,
        },
        headers=headers,
    )
    assert created.status_code == 201
    t_body = created.json()
    assert t_body["status"] == "in_progress"
    assert t_body["tier1_pinned_at"] is not None
    assert t_body["completed_at"] is None

    # Verify `in_progress` appears in active Dashboard Tier-1 & open_total
    dash = (await client.get("/api/v1/dashboard", headers=headers)).json()
    assert dash["alerts"]["open_total"] == 1
    assert len(dash["tier1"]) == 1
    assert dash["tier1"][0]["id"] == t_body["id"]
    assert dash["tier1"][0]["status"] == "in_progress"

    # Transition `in_progress` -> `done`: completed_at set & tier1_pinned_at auto-cleared!
    done_res = await client.patch(
        f"/api/v1/tasks/{t_body['id']}",
        json={"status": "done"},
        headers=headers,
    )
    assert done_res.status_code == 200
    done_body = done_res.json()
    assert done_body["status"] == "done"
    assert done_body["completed_at"] is not None
    assert done_body["tier1_pinned_at"] is None

    # Done task excluded from Tier-1 / Tier-2 active ledger & counted in completed_today
    dash_after = (await client.get("/api/v1/dashboard", headers=headers)).json()
    assert dash_after["tier1"] == []
    assert dash_after["alerts"]["open_total"] == 0
    assert dash_after["alerts"]["completed_today"] == 1

    # Reopen from `done` -> `in_progress` clears completed_at
    reopen = await client.patch(
        f"/api/v1/tasks/{t_body['id']}",
        json={"status": "in_progress"},
        headers=headers,
    )
    assert reopen.status_code == 200
    assert reopen.json()["status"] == "in_progress"
    assert reopen.json()["completed_at"] is None


# ------------------------------------------------------------------ AC-T008-02


async def test_agent_config_persistence_masking_preservation_and_test_connection(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T008-02: GET/PUT /api/v1/agent-config encrypts at rest, masks keys, preserves omitted keys, tests ping."""
    client, user_id, headers, settings = isolated_client

    # Auth enforced on all agent-config endpoints
    for method, path in (
        ("GET", "/api/v1/agent-config"),
        ("PUT", "/api/v1/agent-config"),
        ("POST", "/api/v1/agent-config/test-connection"),
    ):
        assert (await client.request(method, path)).status_code == 401

    # Initial GET auto-seeds sensible defaults from .env
    init_res = await client.get("/api/v1/agent-config", headers=headers)
    assert init_res.status_code == 200
    init_body = init_res.json()
    assert init_body["primary_provider"] == "stub"
    assert init_body["overload_threshold"] == 3
    assert init_body["stale_days_threshold"] == 5
    assert init_body["morning_briefing_time"] == "08:00"
    assert init_body["evening_wrapup_time"] == "21:30"

    # Validation checks (422)
    assert (
        await client.put(
            "/api/v1/agent-config",
            json={"morning_briefing_time": "25:99"},
            headers=headers,
        )
    ).status_code == 422
    assert (
        await client.put(
            "/api/v1/agent-config",
            json={"primary_base_url": "javascript:alert(1)"},
            headers=headers,
        )
    ).status_code == 422

    # Save real keys + ordered backup providers + custom thresholds
    raw_primary_secret = "AIzaSySecretKeyTest9xQ"
    raw_backup_secret = "sk-backup-secret-777xyz"
    raw_stt_secret = "gsk_test_stt_999abc"

    put_res = await client.put(
        "/api/v1/agent-config",
        json={
            "primary_provider": "gemini",
            "primary_model": "gemini-2.5-flash",
            "primary_api_key": raw_primary_secret,
            "backup_providers": [
                {
                    "id": "b-2",
                    "provider": "openai_compatible",
                    "model": "qwen-2.5-72b",
                    "base_url": "https://proxy.example.com/v1",
                    "api_key": raw_backup_secret,
                    "enabled": True,
                    "priority": 2,
                },
                {
                    "id": "b-1",
                    "provider": "groq",
                    "model": "llama-3.3-70b-versatile",
                    "api_key": "gsk_first_backup_111",
                    "enabled": True,
                    "priority": 1,
                },
            ],
            "stt_provider": "groq",
            "stt_model": "whisper-large-v3",
            "stt_api_key": raw_stt_secret,
            "temperature": 0.4,
            "timeout_seconds": 30,
            "max_retries": 2,
            "response_style": "balanced",
            "language": "vi",
            "overload_threshold": 4,
            "stale_days_threshold": 7,
            "monthly_budget_usd": 12.5,
            "custom_instructions": "Luôn trả lời ngắn gọn, ưu tiên mốc giờ Việt Nam.",
        },
        headers=headers,
    )
    assert put_res.status_code == 200
    put_text = put_res.text
    assert raw_primary_secret not in put_text
    assert raw_backup_secret not in put_text
    assert raw_stt_secret not in put_text

    saved = put_res.json()
    assert saved["primary_api_key_masked"] == "AIza••••9xQ"
    assert saved["has_primary_api_key"] is True
    assert saved["stt_api_key_masked"] == "gsk_••••abc"
    assert saved["has_stt_api_key"] is True
    assert [b["id"] for b in saved["backup_providers"]] == ["b-1", "b-2"]
    assert saved["backup_providers"][1]["api_key_masked"] == "sk-b••••xyz"
    assert saved["backup_providers"][1]["has_api_key"] is True
    assert saved["overload_threshold"] == 4
    assert saved["stale_days_threshold"] == 7

    # Verify encrypted at rest in DB (not plaintext!)
    db_row = (
        await db_session.execute(select(AgentConfig).where(AgentConfig.user_id == user_id))
    ).scalar_one()
    assert db_row.primary_api_key_encrypted is not None
    assert db_row.primary_api_key_encrypted.startswith("enc:v1:")
    assert raw_primary_secret not in db_row.primary_api_key_encrypted

    # Second PUT omitting API keys preserves all stored secrets
    keep_res = await client.put(
        "/api/v1/agent-config",
        json={
            "temperature": 0.15,
            "backup_providers": [
                {
                    "id": "b-1",
                    "provider": "groq",
                    "model": "llama-3.3-70b-versatile",
                    "enabled": False,
                    "priority": 1,
                },
                {
                    "id": "b-2",
                    "provider": "openai_compatible",
                    "model": "qwen-2.5-72b",
                    "base_url": "https://proxy.example.com/v1",
                    "enabled": True,
                    "priority": 2,
                },
            ],
        },
        headers=headers,
    )
    assert keep_res.status_code == 200
    kept = keep_res.json()
    assert kept["has_primary_api_key"] is True
    assert kept["primary_api_key_masked"] == "AIza••••9xQ"
    assert kept["has_stt_api_key"] is True
    assert kept["backup_providers"][1]["has_api_key"] is True
    assert kept["backup_providers"][0]["enabled"] is False

    # Explicit empty string clears primary key
    clr_res = await client.put(
        "/api/v1/agent-config",
        json={"primary_api_key": ""},
        headers=headers,
    )
    assert clr_res.status_code == 200
    assert clr_res.json()["has_primary_api_key"] is False
    assert clr_res.json()["primary_api_key_masked"] is None

    # Test-connection REST for stub and missing key
    stub_ping = await client.post(
        "/api/v1/agent-config/test-connection",
        json={"provider": "stub", "model": "stub-rules-v1"},
        headers=headers,
    )
    assert stub_ping.status_code == 200
    assert stub_ping.json()["ok"] is True

    miss_ping = await client.post(
        "/api/v1/agent-config/test-connection",
        json={"provider": "gemini", "model": "gemini-2.5-flash", "slot": "primary"},
        headers=headers,
    )
    assert miss_ping.status_code == 200
    assert miss_ping.json()["ok"] is False

    # Test-connection service with mocked HTTP transport (slot=backup uses saved decrypted key!)
    def ok_transport(req: httpx.Request) -> httpx.Response:
        assert req.headers["authorization"] == f"Bearer {raw_backup_secret}"
        assert str(req.url) == "https://proxy.example.com/v1/chat/completions"
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 3, "completion_tokens": 2},
            },
        )

    svc = AgentConfigService(db_session, settings=settings, user_id=user_id)
    ok_res = await svc.test_connection(
        agent_cfg_schemas.TestConnectionRequest(
            provider="openai_compatible",
            model="qwen-2.5-72b",
            backup_id="b-2",
            slot="backup",
        ),
        transport=httpx.MockTransport(ok_transport),
    )
    assert ok_res.ok is True and ok_res.provider == "openai_compatible"


async def test_runtime_backup_failover_and_per_record_trace_tokens(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T008-02 & AC-T008-03: Ordered backup failover executes healthy backup; /telemetry/traces returns tokens."""
    client, user_id, headers, settings = isolated_client

    await client.put(
        "/api/v1/agent-config",
        json={
            "primary_provider": "gemini",
            "primary_model": "gemini-2.5-flash",
            "primary_api_key": "k-primary",
            "max_retries": 0,
            "monthly_budget_usd": 15.0,
            "custom_instructions": "Ưu tiên hành động 2 phút.",
            "backup_providers": [
                {
                    "id": "disabled-1",
                    "provider": "groq",
                    "model": "llama-3.3-70b-versatile",
                    "api_key": "k-disabled",
                    "enabled": False,
                    "priority": 1,
                },
                {
                    "id": "broken-2",
                    "provider": "openrouter",
                    "model": "google/gemini-2.0-flash-001",
                    "api_key": "k-openrouter",
                    "enabled": True,
                    "priority": 2,
                },
                {
                    "id": "healthy-3",
                    "provider": "openai_compatible",
                    "model": "custom-model",
                    "base_url": "https://llm.local.test/v1",
                    "api_key": "k-healthy",
                    "enabled": True,
                    "priority": 3,
                },
            ],
        },
        headers=headers,
    )

    seen_calls: list[str] = []

    def failover_handler(req: httpx.Request) -> httpx.Response:
        seen_calls.append(req.url.host)
        if req.url.host == "generativelanguage.googleapis.com":
            return httpx.Response(503)
        if req.url.host == "api.groq.com":
            raise AssertionError("Disabled backup provider must not be called!")
        if req.url.host == "openrouter.ai":
            return httpx.Response(429)
        body = json.loads(req.content)
        assert "Ưu tiên hành động 2 phút." in body["messages"][0]["content"]
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": '{"action": "Mở file báo cáo và ghi 3 dòng đầu", "minutes": 3}'
                        }
                    }
                ],
                "usage": {"prompt_tokens": 140, "completion_tokens": 35},
            },
        )

    svc = AgentConfigService(db_session, settings=settings, user_id=user_id)
    runtime_cfg = await svc.build_runtime_llm_config()
    telemetry = TelemetryService(db_session, user_id=user_id)
    router = LLMRouter.from_runtime_config(
        runtime_cfg, recorder=telemetry, transport=httpx.MockTransport(failover_handler)
    )

    trace = TraceContext(graph_name="planning", node_name="first_step")
    draft = await router.complete_structured(
        "first_step",
        {"title": "Viết báo cáo", "description": "", "context_titles": ""},
        FirstStepDraft,
        trace=trace,
    )
    await db_session.commit()

    assert draft.minutes == 3
    assert seen_calls == [
        "generativelanguage.googleapis.com",
        "openrouter.ai",
        "llm.local.test",
    ]

    # Add a synthetic trace span without any LLM usage row to verify None tokens handling
    db_session.add(
        AgentTrace(
            user_id=user_id,
            trace_id="a" * 32,
            span_id="b" * 16,
            graph_name="inbox",
            node_name="guardrail",
            status="ok",
            latency_ms=4,
            trace_metadata={},
        )
    )
    await db_session.commit()

    traces_res = await client.get("/api/v1/telemetry/traces", headers=headers)
    assert traces_res.status_code == 200
    traces = traces_res.json()

    ok_span = next(
        t for t in traces if t["trace_id"] == trace.trace_id and t["status"] == "ok"
    )
    assert ok_span["provider"] == "openai_compatible"
    assert ok_span["tokens_in"] == 140
    assert ok_span["tokens_out"] == 35

    err_spans = [
        t for t in traces if t["trace_id"] == trace.trace_id and t["status"] == "error"
    ]
    assert len(err_spans) == 2
    assert all(s["tokens_in"] == 0 and s["tokens_out"] == 0 for s in err_spans)

    no_llm_span = next(t for t in traces if t["trace_id"] == "a" * 32)
    assert no_llm_span["tokens_in"] is None
    assert no_llm_span["tokens_out"] is None

    summary = (await client.get("/api/v1/telemetry/summary", headers=headers)).json()
    assert summary["monthly_budget_usd"] == 15.0


# ------------------------------------------------------------------ AC-T008-03 (WBR-01)


@pytest.mark.parametrize(
    "unsafe_url",
    [
        "javascript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "file:///etc/passwd",
        "vbscript:msgbox(1)",
        "not-a-url",
    ],
)
async def test_wbr01_rejects_unsafe_source_urls(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    unsafe_url: str,
) -> None:
    """AC-T008-03 / WBR-01: Only http:// and https:// URLs are permitted."""
    client, _uid, headers, _settings = isolated_client

    res = await client.post(
        "/api/v1/context-items",
        json={"title": "Unsafe link", "source_url": unsafe_url, "life_area": "work"},
        headers=headers,
    )
    assert res.status_code == 422

    with pytest.raises(ValidationError):
        ExtractedContextItem(title="Extracted unsafe", source_url=unsafe_url)


async def test_wbr01_allows_http_and_https_urls(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    client, _uid, headers, _settings = isolated_client
    for safe in ("https://docs.example.com/guide", "http://localhost:8000/api/v1/health"):
        res = await client.post(
            "/api/v1/context-items",
            json={"title": "Safe link", "source_url": safe, "life_area": "work"},
            headers=headers,
        )
        assert res.status_code == 201
        assert res.json()["source_url"] == safe
