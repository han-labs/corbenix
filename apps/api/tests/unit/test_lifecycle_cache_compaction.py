"""Unit & integration tests for T-027 (Contract v3.3):
- Done Archive vs 7-day Soft-Delete Trash (`/tasks/trash`, `/restore`, `?permanent=true`, query exclusion)
- Pure-stdlib `TtlLruCache` & `LLMRouter.embed()` LRU TTL Cache + Prompt Prefix Caching alignment
- LLM Semantic Compaction (`liod_summary_compact.yaml`, offline fallback) & Nightly Consolidation
- On-demand Telegram bridge tools (`read_recent_telegram_messages`, `send_telegram_note`)
"""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
import json
import uuid

import httpx
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import agent_routers, core_routers
from app.config import Settings, get_settings
from app.core.cache import TtlLruCache
from app.core.llm_router import (
    GeminiProvider,
    LLMRouter,
    ProviderSpec,
    RuntimeLLMConfig,
    StubProvider,
    clear_embedding_cache,
    get_embedding_cache_stats,
)
from app.main import app as fastapi_app
from app.modules.agent_chat import repository as chat_repo
from app.modules.agent_chat.models import (
    AgentChatMessage,
    AgentChatSummary,
    AgentChatThread,
    UserMemory,
)
from app.modules.agent_chat.tools import set_telegram_note_sender
from app.modules.agent_config.models import AgentConfig
from app.modules.approvals.models import PendingApproval
from app.modules.inbox.models import InboxRaw
from app.modules.memory.models import ContextItem
from app.modules.planning.models import Task
from app.modules.telemetry.models import AgentTrace, LlmUsageLog
from app.modules.telemetry.service import TelemetryService
from app.prompts.loader import PromptRegistry

TEST_TOKEN = "test-corbenix-t027-token"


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
        set_telegram_note_sender(None)
        await db_session.rollback()
        for model in (
            UserMemory,
            AgentChatSummary,
            AgentChatThread,
            AgentChatMessage,
            PendingApproval,
            Task,
            InboxRaw,
            ContextItem,
            AgentConfig,
            AgentTrace,
            LlmUsageLog,
        ):
            await db_session.execute(delete(model).where(model.user_id == uid))
        await db_session.commit()


# ------------------------------------------------------------------ 1. Soft-Delete 7d Trash & Restore


async def test_soft_delete_trash_restore_permanent_and_exclusion(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """Default DELETE soft-deletes into 7d Trash, excludes from board/Liod, supports restore & permanent delete."""
    client, _uid, headers, _settings = isolated_env

    # Create two tasks: one stays active, one gets soft-deleted
    kept = (
        await client.post(
            "/api/v1/tasks",
            json={"title": "Keep Active NCKH Task", "life_area": "study"},
            headers=headers,
        )
    ).json()
    victim = (
        await client.post(
            "/api/v1/tasks",
            json={"title": "Trash Candidate Alpha", "life_area": "work", "tier1_pinned": True},
            headers=headers,
        )
    ).json()

    # Negative: active task cannot be restored
    assert (
        await client.post(f"/api/v1/tasks/{victim['id']}/restore", headers=headers)
    ).status_code == 404

    # Default DELETE -> soft-delete (204)
    del_res = await client.delete(f"/api/v1/tasks/{victim['id']}", headers=headers)
    assert del_res.status_code == 204

    # Hidden from GET /tasks/{id}, PATCH /tasks/{id}, GET /tasks, GET /dashboard, and Liod tools
    assert (await client.get(f"/api/v1/tasks/{victim['id']}", headers=headers)).status_code == 404
    assert (
        await client.patch(
            f"/api/v1/tasks/{victim['id']}",
            json={"title": "Should Not Patch"},
            headers=headers,
        )
    ).status_code == 404
    board_titles = [t["title"] for t in (await client.get("/api/v1/tasks", headers=headers)).json()]
    assert "Keep Active NCKH Task" in board_titles
    assert "Trash Candidate Alpha" not in board_titles

    dash = (await client.get("/api/v1/dashboard", headers=headers)).json()
    tier1_titles = [t["title"] for t in dash["tier1"]]
    assert "Trash Candidate Alpha" not in tier1_titles

    # Verify /tasks/trash route works (not shadowed by /tasks/{task_id}) & holds retention=7
    trash_res = await client.get("/api/v1/tasks/trash", headers=headers)
    assert trash_res.status_code == 200
    trash_body = trash_res.json()
    assert trash_body["retention_days"] == 7
    assert len(trash_body["items"]) == 1
    trashed = trash_body["items"][0]
    assert trashed["id"] == victim["id"]
    del_dt = datetime.fromisoformat(trashed["deleted_at"])
    purge_dt = datetime.fromisoformat(trashed["purge_at"])
    assert (purge_dt - del_dt) == timedelta(days=7)

    # Restore brings it cleanly back onto board & removes from trash
    restored = await client.post(f"/api/v1/tasks/{victim['id']}/restore", headers=headers)
    assert restored.status_code == 200
    assert restored.json()["title"] == "Trash Candidate Alpha"
    assert (await client.get(f"/api/v1/tasks/{victim['id']}", headers=headers)).status_code == 200
    assert (await client.get("/api/v1/tasks/trash", headers=headers)).json()["items"] == []

    # Soft-delete again, then permanent delete clears permanently (and second permanent -> 404)
    assert (await client.delete(f"/api/v1/tasks/{victim['id']}", headers=headers)).status_code == 204
    perm_res = await client.delete(
        f"/api/v1/tasks/{victim['id']}?permanent=true", headers=headers
    )
    assert perm_res.status_code == 204
    assert (await client.get("/api/v1/tasks/trash", headers=headers)).json()["items"] == []
    assert (
        await client.delete(f"/api/v1/tasks/{victim['id']}?permanent=true", headers=headers)
    ).status_code == 404
    assert kept["id"] in [t["id"] for t in (await client.get("/api/v1/tasks", headers=headers)).json()]


# ------------------------------------------------------------------ 2. LRU TTL Embedding Cache & Prefix Alignment


def test_ttl_lru_cache_eviction_and_expiry() -> None:
    """Pure-stdlib `TtlLruCache` enforces `max_size`, LRU ordering, and monotonic TTL expiration."""
    now = 100.0
    cache: TtlLruCache[str, list[float]] = TtlLruCache(
        max_size=2,
        ttl_seconds=10.0,
        clock=lambda: now,
    )
    cache.set("a", [1.0])
    cache.set("b", [2.0])
    assert cache.get("a") == [1.0]  # promotes 'a' so 'b' becomes LRU
    cache.set("c", [3.0])  # evicts 'b'
    assert cache.get("b") is None
    assert cache.get("a") == [1.0]

    # Advance monotonic clock past TTL -> entry 'a' expires cleanly
    now = 111.0
    assert cache.get("a") is None
    stats = cache.stats()
    assert stats["hits"] == 2
    assert stats["misses"] == 2
    assert stats["max_size"] == 2


async def test_llm_router_embedding_cache_isolation_telemetry_and_failure_safety(
    db_session: AsyncSession,
) -> None:
    """`LLMRouter.embed()` caches by `(provider, embedding_model, text)`, skips redundant HTTP/telemetry on hit, and never caches errors."""
    clear_embedding_cache()
    uid = uuid.uuid4()
    telemetry = TelemetryService(db_session, user_id=uid)
    http_calls: list[str] = []
    should_fail = False

    def handler(req: httpx.Request) -> httpx.Response:
        http_calls.append(str(req.url))
        if should_fail:
            return httpx.Response(503, json={"error": "upstream down"})
        body = json.loads(req.content)
        text = body["content"]["parts"][0]["text"]
        seed = 0.7 if "toi nay" in text.lower() or "tối nay" in text.lower() else 0.3
        return httpx.Response(200, json={"embedding": {"values": [seed] * 768}})

    transport = httpx.MockTransport(handler)
    router_v1 = LLMRouter(
        llm=StubProvider(),
        embedder=GeminiProvider("AIzaDummyKey", "gemini-4-hydrogen", "gemini-embedding-001", transport),
        registry=PromptRegistry(),
        pricing=LLMRouter.from_settings().pricing,
        recorder=telemetry,
    )
    router_v2 = LLMRouter(
        llm=StubProvider(),
        embedder=GeminiProvider("AIzaDummyKey", "gemini-4-hydrogen", "text-embedding-004", transport),
        registry=PromptRegistry(),
        pricing=LLMRouter.from_settings().pricing,
        recorder=telemetry,
    )

    try:
        # First call -> HTTP miss
        vec1 = await router_v1.embed(["  Tối nay   làm NCKH "])
        assert len(http_calls) == 1
        assert len(vec1[0]) == 768

        # Second normalized repeat -> cache hit (0 extra HTTP calls & 0 extra telemetry rows!)
        vec2 = await router_v1.embed(["Tối nay làm NCKH"])
        assert vec2 == vec1
        assert len(http_calls) == 1
        logs = (
            await db_session.execute(
                select(LlmUsageLog).where(
                    LlmUsageLog.user_id == uid,
                    LlmUsageLog.model == "gemini-embedding-001",
                )
            )
        ).scalars().all()
        assert len(logs) == 1

        # Different embedding model misses cache cleanly
        await router_v2.embed(["Tối nay làm NCKH"])
        assert len(http_calls) == 2

        # Different diacritics do NOT collide ("Tôi nay" != "Tối nay")
        await router_v1.embed(["Tôi nay làm NCKH"])
        assert len(http_calls) == 3

        # Mixed batch [cached, uncached] embeds ONLY uncached text while preserving order
        batch = await router_v1.embed(["Tối nay làm NCKH", "Viết báo cáo POSE"])
        assert len(batch) == 2
        assert len(http_calls) == 4
        assert batch[0] == vec1[0]

        # Failed call MUST NOT be cached
        should_fail = True
        with pytest.raises(Exception):
            await router_v1.embed(["transient failure query"])
        should_fail = False
        await router_v1.embed(["transient failure query"])
        assert len(http_calls) == 6
        assert get_embedding_cache_stats()["hits"] >= 2
    finally:
        clear_embedding_cache()
        await db_session.execute(delete(LlmUsageLog).where(LlmUsageLog.user_id == uid))
        await db_session.commit()


def test_liod_prompt_prefix_alignment_static_system_across_turns() -> None:
    """Implicit Prompt Prefix Caching: `system` prompt stays byte-identical across turns while `user` carries dynamic time/history."""
    tpl = PromptRegistry().get("liod_agent")
    assert tpl.version == "1.3.0"

    sys1, usr1 = tpl.render(
        current_time_vn="2026-12-07 09:00 VN",
        language="vi",
        response_style="concise",
        custom_instructions="Ưu tiên NCKH",
        long_term_user_memory="- [project] project:nckh: Nghiên cứu khoa học",
        memory_context="(trống)",
        conversation_summary="- User hỏi bảng việc",
        conversation_history="Người dùng: Hôm nay làm gì?",
        user_message="Ghim việc NCKH lên Tier 1",
        tool_observations="(chưa gọi công cụ nào)",
    )
    sys2, usr2 = tpl.render(
        current_time_vn="2026-12-07 15:45 VN",
        language="vi",
        response_style="concise",
        custom_instructions="Ưu tiên NCKH",
        long_term_user_memory="- [project] project:pose: Tối ưu tiểu luận",
        memory_context="- [Doc]: RAG tuning",
        conversation_summary="- Đã ghim NCKH",
        conversation_history="Liod: Đã ghim NCKH.",
        user_message="Xem 3 tin gần nhất trên Telegram",
        tool_observations="[read_recent_telegram_messages] OK",
    )
    assert sys1 == sys2
    assert "<tools>" in sys1
    assert "read_recent_telegram_messages" in sys1
    assert "send_telegram_note" in sys1
    assert "2026-12-07 09:00 VN" in usr1 and "2026-12-07 15:45 VN" in usr2


# ------------------------------------------------------------------ 3. Semantic Compaction & Nightly Consolidation


async def test_semantic_compaction_llm_and_offline_fallback(db_session: AsyncSession) -> None:
    """`refresh_rolling_summary_if_needed` uses `liod_summary_compact` when live LLM active and falls back safely offline."""
    from app.modules.agent_chat.memory_engine import refresh_rolling_summary_if_needed

    uid = uuid.uuid4()
    base_time = datetime.now(UTC) - timedelta(hours=2)
    try:
        for i in range(20):
            await chat_repo.append_message(
                db_session,
                user_id=uid,
                thread_id="compact-llm",
                role="user" if i % 2 == 0 else "assistant",
                content=f"Turn {i}: tiến độ đồ án Corbenix bước {i}",
                created_at=base_time + timedelta(seconds=i * 5),
            )
        await db_session.commit()

        llm_calls = 0

        def handler(_req: httpx.Request) -> httpx.Response:
            nonlocal llm_calls
            llm_calls += 1
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": json.dumps(
                                            {"summary_text": "- Đã thống nhất lộ trình Corbenix v3.3 gọn."}
                                        )
                                    }
                                ]
                            }
                        }
                    ],
                    "usageMetadata": {"promptTokenCount": 50, "candidatesTokenCount": 15},
                },
            )

        live_router = LLMRouter.from_runtime_config(
            RuntimeLLMConfig(
                primary=ProviderSpec("gemini", "gemini-2.5-flash", "AIzaDummyCompactKey"),
                embedding_provider="stub",
            ),
            transport=httpx.MockTransport(handler),
        )
        summary = await refresh_rolling_summary_if_needed(
            db_session,
            user_id=uid,
            thread_id="compact-llm",
            router=live_router,
        )
        assert llm_calls == 1
        assert "Corbenix v3.3" in summary

        # Add 16 more turns (shifting turns 20..21 past the 14-turn working window) & fail HTTP
        for i in range(20, 36):
            await chat_repo.append_message(
                db_session,
                user_id=uid,
                thread_id="compact-llm",
                role="user",
                content=f"Turn {i}: bổ sung test caching",
                created_at=base_time + timedelta(seconds=i * 5),
            )
        await db_session.commit()

        failing_router = LLMRouter.from_runtime_config(
            RuntimeLLMConfig(
                primary=ProviderSpec("gemini", "gemini-2.5-flash", "AIzaDummyCompactKey"),
                embedding_provider="stub",
            ),
            transport=httpx.MockTransport(lambda _r: httpx.Response(500)),
        )
        fallback_summary = await refresh_rolling_summary_if_needed(
            db_session,
            user_id=uid,
            thread_id="compact-llm",
            router=failing_router,
        )
        assert "Corbenix v3.3" in fallback_summary
        assert "bổ sung test caching" in fallback_summary
    finally:
        await db_session.execute(delete(AgentChatSummary).where(AgentChatSummary.user_id == uid))
        await db_session.execute(delete(AgentChatMessage).where(AgentChatMessage.user_id == uid))
        await db_session.commit()


async def test_nightly_consolidation_endpoint_archives_done_purges_trash_and_dedups_memories(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """`POST /api/v1/agent-chat/memories/consolidate` archives >7d done, purges >7d trash, dedups LTM, and excludes trashed tasks from weekly insight."""
    client, uid, headers, _settings = isolated_env
    now = datetime.now(UTC)

    old_done = Task(
        user_id=uid,
        title="Done Older Than 7d",
        life_area="work",
        status="done",
        completed_at=now - timedelta(days=9),
        last_touched_at=now - timedelta(days=9),
    )
    recent_done = Task(
        user_id=uid,
        title="Recent Completed NCKH Paper",
        life_area="study",
        status="done",
        completed_at=now - timedelta(days=2),
        last_touched_at=now - timedelta(days=2),
    )
    expired_trash = Task(
        user_id=uid,
        title="Expired Trash Older Than 7d",
        life_area="life",
        status="done",
        completed_at=now - timedelta(days=1),
        deleted_at=now - timedelta(days=9),
        last_touched_at=now - timedelta(days=9),
    )
    recent_trash = Task(
        user_id=uid,
        title="Recent Trash Excluded From Weekly Insight",
        life_area="personal_project",
        status="done",
        completed_at=now - timedelta(days=1),
        deleted_at=now - timedelta(days=2),
        last_touched_at=now - timedelta(days=2),
    )
    db_session.add_all([old_done, recent_done, expired_trash, recent_trash])

    # Near-duplicate memories (one normalized duplicate + one cosine >= 0.92 semantic duplicate)
    high_vec = [0.8] + [0.0] * 767
    dup_vec = [0.799] + [0.0] * 767
    await chat_repo.upsert_user_memory(
        db_session,
        user_id=uid,
        category="preference",
        memory_key="preference:short_a",
        content="Trả lời ngắn gọn và rõ ràng",
        source="web_chat",
        confidence=0.95,
        embedding=high_vec,
    )
    await chat_repo.upsert_user_memory(
        db_session,
        user_id=uid,
        category="preference",
        memory_key="preference:short_b",
        content="Trả lời ngắn gọn và rõ ràng!",
        source="telegram",
        confidence=0.70,
        embedding=dup_vec,
    )
    await db_session.commit()

    res = await client.post("/api/v1/agent-chat/memories/consolidate", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["archived_done_count"] == 1
    assert body["purged_trash_count"] == 1
    assert body["memories_deduped"] >= 1
    assert body["weekly_insight_updated"] is True

    # Verify old_done -> status='archived' (still retained in DB!)
    await db_session.refresh(old_done)
    assert old_done.status == "archived"

    # Verify expired_trash deleted permanently while recent_trash remains in Trash
    remaining_ids = {
        row.id
        for row in (
            await db_session.execute(select(Task).where(Task.user_id == uid))
        ).scalars()
    }
    assert old_done.id in remaining_ids
    assert recent_done.id in remaining_ids
    assert recent_trash.id in remaining_ids
    assert expired_trash.id not in remaining_ids

    # Weekly insight MUST cite real completed task and NEVER trashed tasks!
    mems = (await client.get("/api/v1/agent-chat/memories", headers=headers)).json()
    by_key = {m["memory_key"]: m for m in mems}
    assert "habit:weekly_rhythm" in by_key
    weekly_text = by_key["habit:weekly_rhythm"]["content"]
    assert "Recent Completed NCKH Paper" in weekly_text
    assert "Recent Trash Excluded" not in weekly_text
    assert "preference:short_b" not in by_key
    assert "preference:short_a" in by_key


async def test_nightly_consolidation_scheduler_job_registered(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """Verify `nightly_memory_and_lifecycle` job registers at 02:00 VN on lifespan startup and unregisters cleanly."""
    _client, _uid, _headers, _settings = isolated_env
    from app import scheduler as app_scheduler

    async with core_routers.register_core_lifespan(fastapi_app):
        async with agent_routers.register_agent_lifespan(fastapi_app):
            job = fastapi_app.state.scheduler.get_job("nightly_memory_and_lifecycle")
            assert job is not None
    assert app_scheduler._active_scheduler is None


# ------------------------------------------------------------------ 4. On-Demand Telegram Bridge Tools


async def test_on_demand_telegram_bridge_keeps_threads_separate(
    isolated_env: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """Web (`default`) & Telegram (`telegram`) histories stay isolated; Liod reads/relays Telegram only on explicit request."""
    client, uid, headers, _settings = isolated_env
    base = datetime.now(UTC) - timedelta(minutes=5)

    for idx, txt in enumerate(
        (
            "Tin nhắn Telegram số 1 cũ hơn",
            "Tin nhắn Telegram số 2: Nhắc họp lab lúc 14h",
            "Tin nhắn Telegram số 3: Đừng quên gửi file số liệu NCKH",
        )
    ):
        await chat_repo.append_message(
            db_session,
            user_id=uid,
            thread_id="telegram",
            role="user",
            content=txt,
            created_at=base + timedelta(seconds=idx * 10),
        )
    await db_session.commit()

    # Normal Web default history stays completely isolated from Telegram
    default_hist = (
        await client.get("/api/v1/agent-chat/history?thread_id=default", headers=headers)
    ).json()
    assert default_hist["messages"] == []

    # On-demand read of last 2 Telegram messages from Web chat
    read_turn = await client.post(
        "/api/v1/agent-chat/messages",
        json={
            "message": "Xem 2 tin nhắn gần nhất tôi nhắn trên Telegram",
            "thread_id": "default",
        },
        headers=headers,
    )
    assert read_turn.status_code == 200
    read_body = read_turn.json()
    tool_names = [tc["tool_name"] for tc in read_body["assistant_message"]["tool_calls"]]
    assert "read_recent_telegram_messages" in tool_names
    assert "gửi file số liệu NCKH" in read_body["assistant_message"]["content"]
    assert "số 1 cũ hơn" not in read_body["assistant_message"]["content"]

    # Send note when Telegram bot disabled -> honest disabled response
    set_telegram_note_sender(None)
    off_turn = await client.post(
        "/api/v1/agent-chat/messages",
        json={
            "message": "Gửi ghi chú qua Telegram 'Nhớ uống nước và check NCKH'",
            "thread_id": "default",
        },
        headers=headers,
    )
    assert off_turn.status_code == 200
    assert "chưa bật" in off_turn.json()["assistant_message"]["content"].lower()

    # Send note when relay callback bound -> delivered cleanly
    relayed: list[str] = []

    async def fake_relay(msg: str) -> bool:
        relayed.append(msg)
        return True

    set_telegram_note_sender(fake_relay)
    on_turn = await client.post(
        "/api/v1/agent-chat/messages",
        json={
            "message": "Gửi ghi chú qua Telegram 'Nhớ uống nước và check NCKH'",
            "thread_id": "default",
        },
        headers=headers,
    )
    assert on_turn.status_code == 200
    assert relayed == ["Nhớ uống nước và check NCKH"]
    assert "send_telegram_note" in [
        tc["tool_name"] for tc in on_turn.json()["assistant_message"]["tool_calls"]
    ]
