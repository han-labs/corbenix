"""Integration tests for Wave 2 REST APIs, auth/CORS, Daily Rhythm, Telemetry, and APScheduler."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
import uuid

from apscheduler.triggers.cron import CronTrigger
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete, text
from sqlalchemy.ext.asyncio import AsyncSession

from app import core_routers
from app.config import Settings, get_settings
from app.main import app as fastapi_app
from app.modules.memory.models import ContextItem
from app.modules.planning.models import Task
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.watchdog.models import WatcherSession
from app.scheduler import register_maintenance_job, run_rhythm_job, unregister_maintenance_job

TEST_TOKEN = "test-corbenix-integration-token"


@pytest.fixture
async def isolated_client(db_session: AsyncSession) -> AsyncIterator[tuple[AsyncClient, uuid.UUID, dict[str, str]]]:
    """Provide an HTTPX client isolated to a disposable test user_id and clean DB teardown."""
    test_user_id = uuid.uuid4()
    test_settings = Settings(
        corbenix_api_token=TEST_TOKEN,
        corbenix_default_user_id=test_user_id,
        cors_origins="http://localhost:5173,http://127.0.0.1:5173",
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
            yield client, test_user_id, headers
    finally:
        fastapi_app.dependency_overrides.clear()
        core_routers.set_pending_approvals_provider(None)
        core_routers.set_rhythm_notifier(None)
        await db_session.rollback()
        for model in (ContextItem, Task, WatcherSession, AgentTrace, LlmUsageLog):
            await db_session.execute(delete(model).where(model.user_id == test_user_id))
        await db_session.commit()


async def test_auth_401_and_cors_allowlist(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str]],
) -> None:
    """AC-T003-01: Protected endpoints require valid Bearer token; CORS allows configured origins only."""
    client, _, headers = isolated_client
    random_id = uuid.uuid4()

    protected_calls = [
        ("GET", "/api/v1/dashboard"),
        ("GET", "/api/v1/tasks"),
        ("POST", "/api/v1/tasks"),
        ("GET", f"/api/v1/tasks/{random_id}"),
        ("PATCH", f"/api/v1/tasks/{random_id}"),
        ("DELETE", f"/api/v1/tasks/{random_id}"),
        ("GET", "/api/v1/context-items"),
        ("POST", "/api/v1/context-items"),
        ("GET", "/api/v1/rhythm/preview"),
        ("GET", "/api/v1/telemetry/summary"),
        ("GET", "/api/v1/telemetry/traces"),
        ("GET", "/api/v1/watchdog/sessions"),
    ]

    for method, path in protected_calls:
        res_missing = await client.request(method, path)
        assert res_missing.status_code == 401, f"{method} {path} did not return 401 without auth"
        res_bad = await client.request(
            method, path, headers={"Authorization": "Bearer wrong-token"}
        )
        assert res_bad.status_code == 401, f"{method} {path} accepted wrong token"

    # Public health endpoint remains accessible without token
    health = await client.get("/api/v1/health")
    assert health.status_code == 200

    # Allowed CORS origin succeeds on preflight & actual GET
    preflight_ok = await client.options(
        "/api/v1/dashboard",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert preflight_ok.status_code == 200
    assert preflight_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"

    get_ok = await client.get(
        "/api/v1/watchdog/sessions",
        headers={**headers, "Origin": "http://localhost:5173"},
    )
    assert get_ok.status_code == 200
    assert get_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert get_ok.json() == {"mode": "phase2_standby", "sessions": []}

    # Disallowed origin is not reflected in CORS headers
    get_evil = await client.get(
        "/api/v1/watchdog/sessions",
        headers={**headers, "Origin": "https://evil.example"},
    )
    assert "access-control-allow-origin" not in get_evil.headers


async def test_tasks_crud_memory_hybrid_dashboard_and_adv_t002_01(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str]],
    db_session: AsyncSession,
) -> None:
    """AC-T003-02: Full CRUD, Context Hybrid Search, Dashboard Contract v1.0 & ADV-T002-01 hydration."""
    client, test_user_id, headers = isolated_client

    # Validation negative checks (422)
    blank_task = await client.post(
        "/api/v1/tasks", json={"title": "   ", "life_area": "work"}, headers=headers
    )
    assert blank_task.status_code == 422
    bad_area = await client.post(
        "/api/v1/tasks", json={"title": "Valid", "life_area": "invalid_area"}, headers=headers
    )
    assert bad_area.status_code == 422

    # 1. Create Context Item with Vietnamese diacritics
    ctx_res = await client.post(
        "/api/v1/context-items",
        json={
            "title": "Tài liệu kiến trúc Corbenix RAG",
            "content": "Hướng dẫn tìm kiếm lai pgvector HNSW và RRF tiếng Việt",
            "source_url": "https://docs.example.com/corbenix-rag",
            "life_area": "work",
        },
        headers=headers,
    )
    assert ctx_res.status_code == 201
    ctx_body = ctx_res.json()
    assert ctx_body["title"] == "Tài liệu kiến trúc Corbenix RAG"
    assert ctx_body["source_url"] == "https://docs.example.com/corbenix-rag"

    # Diacritic-free query finds context item; unrelated noise returns []
    hit_res = await client.get(
        "/api/v1/context-items", params={"q": "tai lieu kien truc corbenix"}, headers=headers
    )
    assert hit_res.status_code == 200
    assert len(hit_res.json()) == 1
    assert hit_res.json()[0]["id"] == ctx_body["id"]

    miss_res = await client.get(
        "/api/v1/context-items", params={"q": "mon an truyen thong hue"}, headers=headers
    )
    assert miss_res.status_code == 200
    assert miss_res.json() == []

    # 2. Create tasks across life areas, overload day (>=3 on same VN day), pinned, and done
    overload_day = datetime(2026, 12, 20, 10, 0, tzinfo=UTC)
    t1 = (
        await client.post(
            "/api/v1/tasks",
            json={
                "title": "Hoàn thiện tài liệu kiến trúc Corbenix",
                "description": "Kiểm tra pgvector HNSW và contract API",
                "life_area": "work",
                "due_at": overload_day.isoformat(),
                "is_important": True,
                "tier1_pinned": True,
                "first_step": "Mở docs/SPEC.md mục 3",
            },
            headers=headers,
        )
    ).json()
    t2 = (
        await client.post(
            "/api/v1/tasks",
            json={
                "title": "Ôn tập hệ thống phân tán",
                "life_area": "study",
                "due_at": (overload_day + timedelta(hours=2)).isoformat(),
            },
            headers=headers,
        )
    ).json()
    t3 = (
        await client.post(
            "/api/v1/tasks",
            json={
                "title": "Chuẩn bị demo cá nhân",
                "life_area": "personal_project",
                "due_at": (overload_day + timedelta(hours=4)).isoformat(),
            },
            headers=headers,
        )
    ).json()
    t_stale = (
        await client.post(
            "/api/v1/tasks",
            json={
                "title": "Việc bỏ quên lâu ngày",
                "description": "Chi tiết đầy đủ cho ADV-T002-01",
                "first_step": "Kiểm tra lại ghi chú cũ",
                "life_area": "life",
                "is_important": False,
            },
            headers=headers,
        )
    ).json()
    t_done = (
        await client.post(
            "/api/v1/tasks",
            json={"title": "Đã xong hôm nay", "life_area": "work"},
            headers=headers,
        )
    ).json()

    # Backdate t_stale.last_touched_at > 5 days in DB to verify stale alert & ADV-T002-01 hydration
    await db_session.execute(
        text("UPDATE tasks SET last_touched_at = :old WHERE id = :tid"),
        {"old": datetime.now(UTC) - timedelta(days=7), "tid": uuid.UUID(t_stale["id"])},
    )
    await db_session.commit()

    patch_done = await client.patch(
        f"/api/v1/tasks/{t_done['id']}", json={"status": "done"}, headers=headers
    )
    assert patch_done.status_code == 200
    assert patch_done.json()["completed_at"] is not None

    # 3. Register T-004 approval hook & verify full Dashboard wire contract
    async def mock_approvals(_session: AsyncSession, _uid: uuid.UUID) -> list[dict[str, object]]:
        return [
            {
                "id": str(uuid.uuid4()),
                "thread_id": "thread-test-1",
                "action_type": "delete_task",
                "target_task_id": t2["id"],
                "proposed_payload": {},
                "summary_text": "Mock approval hook item",
                "status": "pending",
                "expires_at": (datetime.now(UTC) + timedelta(hours=24)).isoformat(),
                "resolved_at": None,
                "resolved_via": None,
                "created_at": datetime.now(UTC).isoformat(),
            }
        ]

    core_routers.set_pending_approvals_provider(mock_approvals)

    dash_res = await client.get("/api/v1/dashboard", headers=headers)
    assert dash_res.status_code == 200
    dash = dash_res.json()

    assert dash["watchdog"] == {"mode": "phase2_standby", "sessions": []}
    assert len(dash["tier1"]) == 3
    assert dash["tier1"][0]["id"] == t1["id"]
    assert dash["tier1"][0]["status"] == "open"
    assert len(dash["tier1"][0]["context_pack"]) == 1
    assert dash["tier1"][0]["context_pack"][0]["id"] == ctx_body["id"]

    # Tier 2 holds the remaining 1 open task across 4 exact life areas
    assert set(dash["tier2"].keys()) == {"work", "study", "personal_project", "life"}
    assert dash["alerts"]["open_total"] == 4
    assert dash["alerts"]["completed_today"] == 1
    assert len(dash["alerts"]["overload_days"]) == 1
    assert dash["alerts"]["overload_days"][0]["date"] == "2026-12-20"
    assert dash["alerts"]["overload_days"][0]["task_count"] == 3
    assert len(dash["alerts"]["overload_days"][0]["task_titles"]) == 3

    # ADV-T002-01 check: stale_tasks returns complete hydrated TaskSummary fields
    assert len(dash["alerts"]["stale_tasks"]) == 1
    stale_entry = dash["alerts"]["stale_tasks"][0]
    assert stale_entry["id"] == t_stale["id"]
    assert stale_entry["description"] == "Chi tiết đầy đủ cho ADV-T002-01"
    assert stale_entry["first_step"] == "Kiểm tra lại ghi chú cũ"
    assert stale_entry["status"] == "open"

    assert len(dash["pending_approvals"]) == 1
    assert dash["pending_approvals"][0]["summary_text"] == "Mock approval hook item"

    # 4. PATCH unpin & clear due_at, GET /tasks/{id}, DELETE -> 204 -> 404
    patch_unpin = await client.patch(
        f"/api/v1/tasks/{t1['id']}",
        json={"tier1_pinned": False, "due_at": None, "inbox_unreviewed": False},
        headers=headers,
    )
    assert patch_unpin.status_code == 200
    assert patch_unpin.json()["tier1_pinned_at"] is None
    assert patch_unpin.json()["due_at"] is None

    get_one = await client.get(f"/api/v1/tasks/{t1['id']}", headers=headers)
    assert get_one.status_code == 200
    assert len(get_one.json()["context_pack"]) == 1

    del_res = await client.delete(f"/api/v1/tasks/{t3['id']}", headers=headers)
    assert del_res.status_code == 204
    assert (await client.get(f"/api/v1/tasks/{t3['id']}", headers=headers)).status_code == 404
    assert (await client.delete(f"/api/v1/tasks/{t3['id']}", headers=headers)).status_code == 404

    # Additional negative & filter checks
    bad_patch = await client.patch(
        f"/api/v1/tasks/{t1['id']}", json={"title": "   "}, headers=headers
    )
    assert bad_patch.status_code == 422
    assert (
        await client.patch(
            f"/api/v1/tasks/{uuid.uuid4()}", json={"title": "Ghost"}, headers=headers
        )
    ).status_code == 404
    assert (
        await client.post(
            "/api/v1/context-items", json={"title": "   "}, headers=headers
        )
    ).status_code == 422

    open_work = (
        await client.get("/api/v1/tasks", params={"status": "open", "life_area": "work"}, headers=headers)
    ).json()
    assert [t["id"] for t in open_work] == [t1["id"]]

    all_ctx = (await client.get("/api/v1/context-items", headers=headers)).json()
    assert len(all_ctx) == 1 and all_ctx[0]["id"] == ctx_body["id"]


async def test_rhythm_preview_and_apscheduler_lifespan(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str]],
) -> None:
    """AC-T003-03: Rhythm preview & APScheduler 08:00 / 21:30 Asia/Ho_Chi_Minh + maintenance hook."""
    client, _, headers = isolated_client

    soon_due = (datetime.now(UTC) + timedelta(hours=12)).isoformat()
    # Create 5 open tasks: 3 occupy Tier 1, leaving 2 in Tier 2 (1 work + 1 study)
    await client.post(
        "/api/v1/tasks",
        json={
            "title": "Nộp báo cáo trong 12h tới",
            "life_area": "work",
            "due_at": soon_due,
            "is_important": True,
            "first_step": "Mở file tổng hợp số liệu",
        },
        headers=headers,
    )
    for idx in range(2):
        await client.post(
            "/api/v1/tasks",
            json={
                "title": f"Tier-1 slot filler {idx}",
                "life_area": "personal_project",
                "is_important": True,
            },
            headers=headers,
        )
    await client.post(
        "/api/v1/tasks",
        json={"title": "Tier-2 Công việc còn lại", "life_area": "work"},
        headers=headers,
    )
    await client.post(
        "/api/v1/tasks",
        json={"title": "Tier-2 Học tập còn lại", "life_area": "study"},
        headers=headers,
    )

    morning_res = await client.get(
        "/api/v1/rhythm/preview", params={"kind": "morning"}, headers=headers
    )
    assert morning_res.status_code == 200
    morning_body = morning_res.json()
    assert morning_body["kind"] == "morning"
    assert "📋 Bảng việc · Điểm tin sáng" in morning_body["message_text"]
    assert "3 việc ưu tiên hôm nay" in morning_body["message_text"]
    assert "Tổng quan 4 mảng" in morning_body["message_text"]
    assert "Nộp báo cáo trong 12h tới" in morning_body["message_text"]
    assert "Tổng mở: 5" in morning_body["message_text"]
    assert "Công việc: 1" in morning_body["message_text"]
    assert "Học tập: 1" in morning_body["message_text"]
    for jargon in ("Tầng 1", "Tầng 2", "HITL"):
        assert jargon not in morning_body["message_text"]

    evening_res = await client.get(
        "/api/v1/rhythm/preview", params={"kind": "evening"}, headers=headers
    )
    assert evening_res.status_code == 200
    evening_body = evening_res.json()
    assert evening_body["kind"] == "evening"
    assert "📋 Bảng việc · Tổng kết tối" in evening_body["message_text"]
    assert "Chờ duyệt" in evening_body["message_text"]
    assert "Hạn chót trong 48 giờ tới (1)" in evening_body["message_text"]
    for jargon in ("Tầng 1", "Tầng 2", "HITL"):
        assert jargon not in evening_body["message_text"]

    bad_kind = await client.get(
        "/api/v1/rhythm/preview", params={"kind": "noon"}, headers=headers
    )
    assert bad_kind.status_code == 422

    # Verify APScheduler lifespan registers 08:00 & 21:30 VN cron triggers + maintenance hook
    async def dummy_maintenance() -> None:
        return None

    register_maintenance_job(
        "test_hourly_approval_expiry", dummy_maintenance, {"trigger": "interval", "hours": 1}
    )

    delivered: list[tuple[str, str]] = []

    async def capture_notifier(kind: str, text_msg: str) -> None:
        delivered.append((kind, text_msg))

    core_routers.set_rhythm_notifier(capture_notifier)

    try:
        async with core_routers.register_core_lifespan(fastapi_app):
            scheduler = fastapi_app.state.scheduler
            assert scheduler.running is True
            assert str(scheduler.timezone) == "Asia/Ho_Chi_Minh"

            morning_job = scheduler.get_job("daily_morning_briefing")
            evening_job = scheduler.get_job("daily_evening_wrapup")
            maint_job = scheduler.get_job("test_hourly_approval_expiry")
            assert morning_job is not None and isinstance(morning_job.trigger, CronTrigger)
            assert evening_job is not None and isinstance(evening_job.trigger, CronTrigger)
            assert maint_job is not None

            m_fields = {f.name: str(f) for f in morning_job.trigger.fields}
            e_fields = {f.name: str(f) for f in evening_job.trigger.fields}
            assert m_fields["hour"] == "8" and m_fields["minute"] == "0"
            assert e_fields["hour"] == "21" and e_fields["minute"] == "30"

            # Registering a maintenance job after startup also attaches immediately
            register_maintenance_job("test_audio_purge", dummy_maintenance, {"hour": 3, "minute": 15})
            assert scheduler.get_job("test_audio_purge") is not None

            # Running rhythm job invokes notifier cleanly
            msg_out = await run_rhythm_job("morning")
            assert "📋 Bảng việc · Điểm tin sáng" in msg_out
            assert len(delivered) == 1 and delivered[0][0] == "morning"
    finally:
        unregister_maintenance_job("test_hourly_approval_expiry")
        unregister_maintenance_job("test_audio_purge")

    assert fastapi_app.state.scheduler is None


async def test_telemetry_summary_traces_and_watchdog_active_session(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str]],
    db_session: AsyncSession,
) -> None:
    """AC-T003-04: Telemetry REST aggregates persisted traces/usage; Watchdog reads real sessions."""
    client, test_user_id, headers = isolated_client

    # Trigger real TelemetryService persistence via Memory hybrid embedding call
    await client.post(
        "/api/v1/context-items",
        json={"title": "Trace verification note", "content": "pgvector telemetry check"},
        headers=headers,
    )

    bad_month = await client.get(
        "/api/v1/telemetry/summary", params={"month": "2026/12"}, headers=headers
    )
    assert bad_month.status_code == 422

    summary_res = await client.get("/api/v1/telemetry/summary", headers=headers)
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["total_traces"] >= 1
    assert summary["error_count"] == 0
    assert summary["monthly_budget_usd"] == 5.0
    assert len(summary["by_provider"]) >= 1
    assert summary["by_provider"][0]["provider"] == "stub"

    traces_res = await client.get(
        "/api/v1/telemetry/traces", params={"limit": 10}, headers=headers
    )
    assert traces_res.status_code == 200
    traces = traces_res.json()
    assert len(traces) >= 1
    assert traces[0]["graph_name"] == "memory"
    assert traces[0]["provider"] == "stub"

    # Insert a real WatcherSession row and verify Watchdog endpoint reports it honestly
    db_session.add(
        WatcherSession(
            user_id=test_user_id,
            tool_name="codex",
            session_key="sess-001",
            project_name="corbenix",
            status="waiting_approval",
            summary="Awaiting terminal approval",
        )
    )
    await db_session.commit()

    wd_res = await client.get("/api/v1/watchdog/sessions", headers=headers)
    assert wd_res.status_code == 200
    wd = wd_res.json()
    assert wd["mode"] == "active"
    assert len(wd["sessions"]) == 1
    assert wd["sessions"][0]["status"] == "waiting_approval"
