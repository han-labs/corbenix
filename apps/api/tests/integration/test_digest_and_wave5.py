"""Integration tests for T-010: Daily Tech Digest, 7d purge, Paged Traces, Sandbox Test."""

from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
import uuid
from zoneinfo import ZoneInfo

import httpx
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import scheduler
from app.agent_routers import register_agent_lifespan
from app.config import Settings, get_settings
from app.core.telemetry import LLMCallRecord
from app.main import app as fastapi_app
from app.modules.agent_config import schemas as agent_cfg_schemas
from app.modules.agent_config.models import AgentConfig
from app.modules.agent_config.service import AgentConfigService
from app.modules.digest.models import DigestItem
from app.modules.digest.service import DigestService
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.telemetry.service import TelemetryService

TEST_TOKEN = "test-corbenix-t010-token"
VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")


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
        for model in (DigestItem, AgentConfig, AgentTrace, LlmUsageLog):
            await db_session.execute(delete(model).where(model.user_id == test_user_id))
        await db_session.commit()


# ------------------------------------------------------------------ AC-T010-01


async def test_digest_auth_wbr01_filtering_and_save_read_mutations(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """AC-T010-01: Auth, WBR-01 URL guard, daily date filtering, toggle-save, mark-read, 404."""
    client, _user_id, headers, _settings = isolated_client

    # Unauthenticated requests rejected
    unauth = await client.get("/api/v1/digest")
    assert unauth.status_code == 401
    assert (await client.post(f"/api/v1/digest/{uuid.uuid4()}/toggle-save")).status_code == 401
    assert (await client.post(f"/api/v1/digest/{uuid.uuid4()}/mark-read")).status_code == 401

    # WBR-01 rejects javascript: scheme and blank fields
    bad_url = await client.post(
        "/api/v1/digest",
        json={
            "title": "XSS Probe",
            "source_name": "Probe",
            "source_url": "javascript:alert(1)",
            "category": "engineering",
            "summary": "Should be rejected",
        },
        headers=headers,
    )
    assert bad_url.status_code == 422

    blank_title = await client.post(
        "/api/v1/digest",
        json={
            "title": "   ",
            "source_name": "Probe",
            "source_url": "https://example.com/post",
            "category": "engineering",
            "summary": "Valid summary",
        },
        headers=headers,
    )
    assert blank_title.status_code == 422

    bad_date = await client.get("/api/v1/digest?date=not-a-date", headers=headers)
    assert bad_date.status_code == 422

    # Seed across today and past 2 days + 1 older already-saved item (> 7d ago)
    today_vn = datetime.now(UTC).astimezone(VN_TZ).date()
    yesterday_vn = today_vn - timedelta(days=1)
    old_saved_day = today_vn - timedelta(days=10)

    r_today_1 = await client.post(
        "/api/v1/digest",
        json={
            "title": "Bài hôm nay 1",
            "source_name": "Tech Blog",
            "source_url": "https://example.com/today-1",
            "category": "ai_models",
            "published_date": today_vn.isoformat(),
            "summary": "Tóm tắt ngắn hôm nay.",
            "key_takeaways": ["Ý chính 1", "Ý chính 2"],
            "reader_content": "Nội dung đọc chi tiết 1.",
        },
        headers=headers,
    )
    assert r_today_1.status_code == 201
    id_today_1 = r_today_1.json()["id"]

    r_yesterday = await client.post(
        "/api/v1/digest",
        json={
            "title": "Bài hôm qua",
            "source_name": "PostgreSQL Notes",
            "source_url": "https://example.com/yesterday",
            "category": "engineering",
            "published_date": yesterday_vn.isoformat(),
            "summary": "Tóm tắt ngày hôm qua.",
        },
        headers=headers,
    )
    assert r_yesterday.status_code == 201
    id_yesterday = r_yesterday.json()["id"]

    r_old_saved = await client.post(
        "/api/v1/digest",
        json={
            "title": "Bài cũ đã lưu 10 ngày trước",
            "source_name": "Archive",
            "source_url": "https://example.com/old-saved",
            "category": "tooling",
            "published_date": old_saved_day.isoformat(),
            "summary": "Cần được giữ vĩnh viễn trong Đã lưu.",
            "is_saved": True,
        },
        headers=headers,
    )
    assert r_old_saved.status_code == 201
    assert r_old_saved.json()["is_saved"] is True

    # Default GET selects newest date in 7-day window; available_dates excludes >7d dates
    feed_default = await client.get("/api/v1/digest", headers=headers)
    assert feed_default.status_code == 200
    body_default = feed_default.json()
    assert body_default["selected_date"] == today_vn.isoformat()
    assert body_default["retention_days"] == 7
    assert body_default["saved_count"] == 1
    assert [it["title"] for it in body_default["items"]] == ["Bài hôm nay 1"]
    assert body_default["available_dates"] == [
        today_vn.isoformat(),
        yesterday_vn.isoformat(),
    ]

    # Filter explicitly by yesterday
    feed_yday = await client.get(
        f"/api/v1/digest?date={yesterday_vn.isoformat()}", headers=headers
    )
    assert feed_yday.status_code == 200
    assert [it["id"] for it in feed_yday.json()["items"]] == [id_yesterday]

    # Toggle-save moves saved_count 1 -> 2 -> 1 and saved_only returns all saved across dates
    toggled_on = await client.post(
        f"/api/v1/digest/{id_today_1}/toggle-save", headers=headers
    )
    assert toggled_on.status_code == 200
    assert toggled_on.json()["is_saved"] is True

    saved_feed = await client.get("/api/v1/digest?saved_only=true", headers=headers)
    assert saved_feed.status_code == 200
    saved_body = saved_feed.json()
    assert saved_body["selected_date"] is None
    assert saved_body["saved_count"] == 2
    assert {it["title"] for it in saved_body["items"]} == {
        "Bài hôm nay 1",
        "Bài cũ đã lưu 10 ngày trước",
    }

    toggled_off = await client.post(
        f"/api/v1/digest/{id_today_1}/toggle-save", headers=headers
    )
    assert toggled_off.status_code == 200
    assert toggled_off.json()["is_saved"] is False

    # Mark-read updates persisted flag; unknown id returns 404
    marked = await client.post(
        f"/api/v1/digest/{id_today_1}/mark-read", headers=headers
    )
    assert marked.status_code == 200
    assert marked.json()["is_read"] is True

    missing_id = uuid.uuid4()
    assert (
        await client.post(f"/api/v1/digest/{missing_id}/toggle-save", headers=headers)
    ).status_code == 404
    assert (
        await client.post(f"/api/v1/digest/{missing_id}/mark-read", headers=headers)
    ).status_code == 404


async def test_digest_seven_day_purge_preserves_saved_and_scheduler_registered(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T010-01: Unsaved articles >7d purged; boundary 7d and saved >7d preserved; daily job registered."""
    client, user_id, headers, _settings = isolated_client
    today_vn = date(2026, 12, 5)
    now_utc = datetime(2026, 12, 5, 10, 0, tzinfo=VN_TZ).astimezone(UTC)

    scenarios = [
        ("Expired unsaved -10d", today_vn - timedelta(days=10), False),
        ("Expired unsaved -8d", today_vn - timedelta(days=8), False),
        ("Boundary unsaved -7d", today_vn - timedelta(days=7), False),
        ("Fresh unsaved 0d", today_vn, False),
        ("Saved antique -30d", today_vn - timedelta(days=30), True),
    ]
    for title, pub_day, saved in scenarios:
        res = await client.post(
            "/api/v1/digest",
            json={
                "title": title,
                "source_name": "Retention Probe",
                "source_url": f"https://example.com/{pub_day.isoformat()}/{int(saved)}",
                "category": "engineering",
                "published_date": pub_day.isoformat(),
                "summary": title,
                "is_saved": saved,
            },
            headers=headers,
        )
        assert res.status_code == 201

    purged = await DigestService.purge_expired_unsaved(
        db_session,
        retention_days=7,
        timezone="Asia/Ho_Chi_Minh",
        now_utc=now_utc,
        user_id=user_id,
    )
    assert purged == 2

    remaining_titles = set(
        (
            await db_session.execute(
                select(DigestItem.title).where(DigestItem.user_id == user_id)
            )
        )
        .scalars()
        .all()
    )
    assert remaining_titles == {
        "Boundary unsaved -7d",
        "Fresh unsaved 0d",
        "Saved antique -30d",
    }

    # Lifespan registers daily_digest_purge alongside existing maintenance jobs
    async with register_agent_lifespan(fastapi_app):
        assert "daily_digest_purge" in scheduler._pending_maintenance_jobs
        _fn, trigger = scheduler._pending_maintenance_jobs["daily_digest_purge"]
        assert trigger == {"hour": 3, "minute": 45}


# ------------------------------------------------------------------ AC-T010-02


async def test_telemetry_paged_traces_ordering_enrichment_and_bounds(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T010-02: GET /api/v1/telemetry/traces/paged paginates newest-first with tokens + preserves /traces."""
    client, user_id, headers, _settings = isolated_client
    telemetry = TelemetryService(db_session, user_id=user_id, timezone="Asia/Ho_Chi_Minh")

    base_ts = datetime(2026, 12, 5, 12, 0, 0, tzinfo=UTC)
    for idx in range(18):
        trace_id = f"tr-paged-{idx:02d}"
        await telemetry.record_llm_call(
            LLMCallRecord(
                trace_id=trace_id,
                span_id=f"sp-paged-{idx:02d}",
                parent_span_id=None,
                graph_name="sandbox",
                node_name=f"node_{idx:02d}",
                prompt_name="sandbox_test",
                prompt_version="1.0.0",
                prompt_hash="abc123",
                status="ok",
                latency_ms=40 + idx,
                provider="gemini",
                model="gemini-2.5-flash",
                tokens_in=100 + idx,
                tokens_out=25 + idx,
                estimated_cost_usd=Decimal("0.000120"),
            )
        )
    await db_session.commit()

    # Ensure strictly distinct `created_at` ordering matching node index 00..17
    rows = list(
        (
            await db_session.execute(
                select(AgentTrace).where(AgentTrace.user_id == user_id)
            )
        )
        .scalars()
        .all()
    )
    for row in rows:
        idx = int(row.node_name.split("_")[1])
        row.created_at = base_ts + timedelta(seconds=idx)
    await db_session.commit()

    # Auth required + bounds check
    assert (await client.get("/api/v1/telemetry/traces/paged")).status_code == 401
    assert (
        await client.get("/api/v1/telemetry/traces/paged?page=0", headers=headers)
    ).status_code == 422
    assert (
        await client.get("/api/v1/telemetry/traces/paged?page_size=51", headers=headers)
    ).status_code == 422

    # Default page=1, page_size=15 -> newest 15 spans (node_17 down to node_03)
    p1 = await client.get("/api/v1/telemetry/traces/paged", headers=headers)
    assert p1.status_code == 200
    p1_body = p1.json()
    assert p1_body["total"] == 18
    assert p1_body["page"] == 1
    assert p1_body["page_size"] == 15
    assert p1_body["total_pages"] == 2
    assert len(p1_body["items"]) == 15
    assert p1_body["items"][0]["node_name"] == "node_17"
    assert p1_body["items"][0]["tokens_in"] == 117
    assert p1_body["items"][0]["tokens_out"] == 42
    assert p1_body["items"][0]["provider"] == "gemini"
    assert p1_body["items"][0]["model"] == "gemini-2.5-flash"
    assert p1_body["items"][-1]["node_name"] == "node_03"

    # Page 2 -> remaining 3 spans (node_02 down to node_00)
    p2 = await client.get(
        "/api/v1/telemetry/traces/paged?page=2&page_size=15", headers=headers
    )
    assert p2.status_code == 200
    p2_body = p2.json()
    assert p2_body["total"] == 18
    assert p2_body["page"] == 2
    assert [it["node_name"] for it in p2_body["items"]] == [
        "node_02",
        "node_01",
        "node_00",
    ]

    # Page past end returns empty list cleanly
    p_empty = await client.get(
        "/api/v1/telemetry/traces/paged?page=5&page_size=15", headers=headers
    )
    assert p_empty.status_code == 200
    assert p_empty.json()["items"] == []
    assert p_empty.json()["total"] == 18

    # Existing unpaged `/traces` endpoint remains backward compatible
    legacy = await client.get("/api/v1/telemetry/traces?limit=5", headers=headers)
    assert legacy.status_code == 200
    legacy_items = legacy.json()
    assert isinstance(legacy_items, list) and len(legacy_items) == 5
    assert legacy_items[0]["node_name"] == "node_17"


# ------------------------------------------------------------------ AC-T010-03


async def test_sandbox_test_stub_endpoint_and_backup_failover(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T010-03: Sandbox test runs 1 turn via active saved config, supports failover, records telemetry."""
    client, user_id, headers, settings = isolated_client

    # Unauthenticated & blank prompt validation
    assert (
        await client.post("/api/v1/agent-config/sandbox-test", json={"prompt": "Hi"})
    ).status_code == 401
    assert (
        await client.post(
            "/api/v1/agent-config/sandbox-test",
            json={"prompt": "   "},
            headers=headers,
        )
    ).status_code == 422

    # Save English + detailed style config and run REST sandbox-test under StubProvider
    put_res = await client.put(
        "/api/v1/agent-config",
        json={
            "primary_provider": "stub",
            "primary_model": "stub-rules-v1",
            "response_style": "detailed",
            "language": "en",
            "monthly_budget_usd": 20.0,
        },
        headers=headers,
    )
    assert put_res.status_code == 200

    stub_res = await client.post(
        "/api/v1/agent-config/sandbox-test",
        json={"prompt": "Summarize today priorities"},
        headers=headers,
    )
    assert stub_res.status_code == 200
    stub_body = stub_res.json()
    assert stub_body["ok"] is True
    assert stub_body["provider"] == "stub"
    assert stub_body["model"] == "stub-rules-v1"
    assert stub_body["latency_ms"] >= 0
    assert "detailed" in stub_body["reply_text"]
    assert "Summarize today priorities" in stub_body["reply_text"]

    # Confirm telemetry recorded the sandbox span
    trace_page = await client.get("/api/v1/telemetry/traces/paged", headers=headers)
    assert trace_page.status_code == 200
    assert trace_page.json()["total"] >= 1
    latest = trace_page.json()["items"][0]
    assert latest["graph_name"] == "sandbox"
    assert latest["node_name"] == "sandbox_test"
    assert latest["prompt_name"] == "sandbox_test"

    # Configure primary Gemini (503 failure) -> backup openai_compatible (200 success)
    await client.put(
        "/api/v1/agent-config",
        json={
            "primary_provider": "gemini",
            "primary_model": "gemini-2.5-flash",
            "primary_api_key": "k-primary-fail",
            "max_retries": 0,
            "response_style": "concise",
            "language": "vi",
            "backup_providers": [
                {
                    "id": "b-sandbox-ok",
                    "provider": "openai_compatible",
                    "model": "sandbox-backup-7b",
                    "base_url": "https://sandbox-backup.test/v1",
                    "api_key": "k-backup-ok",
                    "enabled": True,
                    "priority": 1,
                }
            ],
        },
        headers=headers,
    )

    seen_hosts: list[str] = []

    def failover_transport(request: httpx.Request) -> httpx.Response:
        seen_hosts.append(request.url.host)
        if "generativelanguage.googleapis.com" in request.url.host:
            return httpx.Response(503, json={"error": {"message": "Primary overloaded"}})
        if request.url.host == "sandbox-backup.test":
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": '{"reply_text": "Phản hồi thành công từ backup proxy"}'
                            }
                        }
                    ],
                    "usage": {"prompt_tokens": 18, "completion_tokens": 9},
                },
            )
        raise AssertionError(f"Unexpected outbound host: {request.url}")

    svc = AgentConfigService(db_session, settings=settings, user_id=user_id)
    failover_res = await svc.run_sandbox_test(
        agent_cfg_schemas.SandboxTestRequest(prompt="Kiểm tra failover"),
        transport=httpx.MockTransport(failover_transport),
    )
    assert failover_res.ok is True
    assert failover_res.provider == "openai_compatible"
    assert failover_res.model == "sandbox-backup-7b"
    assert failover_res.reply_text == "Phản hồi thành công từ backup proxy"
    assert "generativelanguage.googleapis.com" in seen_hosts
    assert "sandbox-backup.test" in seen_hosts
