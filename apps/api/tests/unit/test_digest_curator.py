"""Unit & mocked-HTTP integration tests for T-018: RSS/Atom Fetcher, Vector Dedup, Whitelist CRUD, Maker–Critic."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
import json
import uuid

import httpx
from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import LLMRouter, StubProvider
from app.main import app as fastapi_app
from app.modules.agent_config.models import AgentConfig
from app.modules.digest import fetcher
from app.modules.digest.curator_graph import DigestCuratorGraph, classify_drama_clickbait
from app.modules.digest.models import DigestItem, DigestSource
from app.modules.digest.service import DEFAULT_AI_SOURCES, DigestService
from app.modules.telemetry.models import AgentTrace, LlmUsageLog

TEST_TOKEN = "test-corbenix-t018-token"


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
        for model in (DigestItem, DigestSource, AgentConfig, AgentTrace, LlmUsageLog):
            await db_session.execute(delete(model).where(model.user_id == test_user_id))
        await db_session.commit()


def test_rss_atom_parser_html_sanitizer_and_url_normalizer() -> None:
    """Verify RSS 2.0 + Atom parsing, HTML script stripping, unsafe scheme rejection, and UTM normalization."""
    assert fetcher.normalize_url("https://simonwillison.net/2026/post/?utm_source=rss&ref=x#top") == (
        "https://simonwillison.net/2026/post"
    )
    assert fetcher.normalize_url("javascript:alert(1)") is None

    atom_xml = """<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>AI Feed</title>
      <entry>
        <title>pgvector 0.8 HNSW Iterative Scans</title>
        <link rel="alternate" href="https://example.com/pgvector-08/?utm_medium=feed"/>
        <published>2026-12-06T08:00:00Z</published>
        <content type="html">&lt;script&gt;bad()&lt;/script&gt;&lt;p&gt;pgvector 0.8 adds &lt;b&gt;iterative HNSW scans&lt;/b&gt; reducing latency to 12ms.&lt;/p&gt;</content>
      </entry>
      <entry>
        <title>Malformed XSS Entry</title>
        <link rel="alternate" href="javascript:alert(1)"/>
        <summary>Should be skipped cleanly</summary>
      </entry>
    </feed>"""

    atom_items = fetcher.parse_feed_xml(atom_xml, source_name="Atom Blog", max_items=5)
    assert len(atom_items) == 1
    assert atom_items[0].title == "pgvector 0.8 HNSW Iterative Scans"
    assert atom_items[0].source_url == "https://example.com/pgvector-08/?utm_medium=feed"
    assert "bad()" not in atom_items[0].raw_content
    assert "iterative HNSW scans" in atom_items[0].raw_content

    rss_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
      <channel>
        <title>Engineering RSS</title>
        <item>
          <title>Building Reliable LLM Tool Contracts</title>
          <link>https://example.com/llm-tools</link>
          <pubDate>Sun, 06 Dec 2026 03:00:00 GMT</pubDate>
          <content:encoded><![CDATA[<p>Typed JSON schemas reduce parser failures by 40% in production pipelines.</p>]]></content:encoded>
        </item>
      </channel>
    </rss>"""

    rss_items = fetcher.parse_feed_xml(rss_xml, source_name="Eng RSS", max_items=5)
    assert len(rss_items) == 1
    assert rss_items[0].source_url == "https://example.com/llm-tools"
    assert "40%" in rss_items[0].raw_content


async def test_digest_sources_auto_seed_and_crud_endpoints(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
) -> None:
    """AC-T018-02: GET seeds 6 top AI feeds; POST/PATCH/DELETE enforce http(s) & 404 boundaries."""
    client, _user_id, headers, _settings = isolated_client

    # Auth required
    assert (await client.get("/api/v1/digest/sources")).status_code == 401
    assert (await client.post("/api/v1/digest/refresh")).status_code == 401

    res_init = await client.get("/api/v1/digest/sources", headers=headers)
    assert res_init.status_code == 200
    sources = res_init.json()
    assert len(sources) == len(DEFAULT_AI_SOURCES) == 6
    assert {s["name"] for s in sources} == {s["name"] for s in DEFAULT_AI_SOURCES}

    # WBR-01 rejects javascript: URL
    bad_src = await client.post(
        "/api/v1/digest/sources",
        json={"name": "XSS Feed", "feed_url": "javascript:alert(1)", "source_type": "rss"},
        headers=headers,
    )
    assert bad_src.status_code == 422

    # Add custom AI engineering feed
    created = await client.post(
        "/api/v1/digest/sources",
        json={
            "name": "Anthropic Engineering",
            "feed_url": "https://www.anthropic.com/news/rss.xml",
            "source_type": "blog",
            "enabled": True,
        },
        headers=headers,
    )
    assert created.status_code == 201
    created_id = created.json()["id"]

    # Toggle enabled=False via PATCH
    patched = await client.patch(
        f"/api/v1/digest/sources/{created_id}",
        json={"enabled": False, "name": "Anthropic Eng Updated"},
        headers=headers,
    )
    assert patched.status_code == 200
    assert patched.json()["enabled"] is False
    assert patched.json()["name"] == "Anthropic Eng Updated"

    # Delete source & 404 on second delete
    deleted = await client.delete(f"/api/v1/digest/sources/{created_id}", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    assert (await client.delete(f"/api/v1/digest/sources/{created_id}", headers=headers)).status_code == 404


async def test_refresh_fetches_dedups_url_and_vector_filters_drama_and_isolates_errors(
    isolated_client: tuple[AsyncClient, uuid.UUID, dict[str, str], Settings],
    db_session: AsyncSession,
) -> None:
    """AC-T018-03: Refresh deduplicates by URL + >=0.90 cosine vector, drops drama, persists embeddings."""
    client, user_id, headers, settings = isolated_client

    # Seed defaults then disable all default URLs, leaving 2 controlled mocked sources
    sources = (await client.get("/api/v1/digest/sources", headers=headers)).json()
    for src in sources:
        await client.patch(
            f"/api/v1/digest/sources/{src['id']}",
            json={"enabled": False},
            headers=headers,
        )

    await client.post(
        "/api/v1/digest/sources",
        json={"name": "Mock AI Blog", "feed_url": "https://mock-ai.test/rss.xml", "source_type": "blog"},
        headers=headers,
    )
    await client.post(
        "/api/v1/digest/sources",
        json={"name": "Broken Feed", "feed_url": "https://broken-ai.test/rss.xml", "source_type": "rss"},
        headers=headers,
    )

    rss_payload = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Mock AI</title>
      <item>
        <title>pgvector 0.8 HNSW Iterative Index Scans</title>
        <link>https://mock-ai.test/pgvector-hnsw</link>
        <pubDate>Sun, 06 Dec 2026 04:00:00 GMT</pubDate>
        <description>PostgreSQL extension pgvector 0.8 introduces iterative HNSW index scans to maintain high recall with filtered queries.</description>
      </item>
      <item>
        <title>pgvector 0.8 HNSW Iterative Index Scans UTM Mirror</title>
        <link>https://mock-ai.test/pgvector-hnsw/?utm_source=x#ref</link>
        <pubDate>Sun, 06 Dec 2026 04:05:00 GMT</pubDate>
        <description>Duplicate URL differing only in tracking query string.</description>
      </item>
      <item>
        <title>pgvector 0.8 HNSW Iterative Index Scans</title>
        <link>https://mirror-blog.test/reposted-pgvector</link>
        <pubDate>Sun, 06 Dec 2026 04:10:00 GMT</pubDate>
        <description>PostgreSQL extension pgvector 0.8 introduces iterative HNSW index scans to maintain high recall with filtered queries.</description>
      </item>
      <item>
        <title>SHOCKING: Founder beef DESTROYED AI startup CEO drama!!!</title>
        <link>https://mock-ai.test/drama-gossip</link>
        <pubDate>Sun, 06 Dec 2026 04:15:00 GMT</pubDate>
        <description>You won't believe this sensational gossip scandal!</description>
      </item>
      <item>
        <title>LangGraph AsyncPostgresSaver Durable Checkpointing</title>
        <link>https://mock-ai.test/langgraph-postgres</link>
        <pubDate>Sun, 06 Dec 2026 04:20:00 GMT</pubDate>
        <description>AsyncPostgresSaver persists LangGraph workflow checkpoints across restarts and human-in-the-loop approvals.</description>
      </item>
    </channel></rss>"""

    def mock_feed_transport(request: httpx.Request) -> httpx.Response:
        if request.url.host == "mock-ai.test":
            return httpx.Response(200, text=rss_payload)
        if request.url.host == "broken-ai.test":
            return httpx.Response(503, text="Service unavailable")
        raise AssertionError(f"Unexpected host: {request.url}")

    svc = DigestService(db_session, settings=settings, user_id=user_id)
    now_utc = datetime(2026, 12, 6, 8, 0, tzinfo=UTC)
    report = await svc.refresh_from_sources(
        transport=httpx.MockTransport(mock_feed_transport),
        max_items_per_source=5,
        now_utc=now_utc,
    )

    assert report.sources_checked == 2
    assert report.fetched == 5
    assert report.deduped == 2  # 1 normalized URL match + 1 vector similarity >= 0.90
    assert report.drama_filtered == 1
    assert report.rejected_ungrounded == 0
    assert report.published == 2
    assert len(report.errors) == 1 and "Broken Feed" in report.errors[0]
    assert {it.title for it in report.items} == {
        "pgvector 0.8 HNSW Iterative Index Scans",
        "LangGraph AsyncPostgresSaver Durable Checkpointing",
    }

    db_rows = (
        await db_session.execute(select(DigestItem).where(DigestItem.user_id == user_id))
    ).scalars().all()
    assert len(db_rows) == 2
    assert all(r.citation_grounded is True and r.embedding is not None for r in db_rows)


async def test_maker_critic_one_revision_recovery_and_ungrounded_rejection() -> None:
    """Maker–Critic allows max 1 revision to fix citation; persistent hallucination is dropped."""
    article = fetcher.FetchedArticle(
        title="Qwen 2.5 Coder 32B Benchmarks on HumanEval",
        source_name="Hugging Face Blog",
        source_url="https://huggingface.co/blog/qwen25-coder",
        published_date=datetime(2026, 12, 6, tzinfo=UTC).date(),
        raw_content="Qwen 2.5 Coder 32B achieves 92.7 score on HumanEval and supports 128K context window.",
    )

    # Case A: Attempt 1 fails cited_url, Attempt 2 fixes it cleanly -> approved after 1 revision
    router_a = LLMRouter.from_settings(Settings(llm_provider="stub"))
    attempt_counter = {"n": 0}

    def maker_fix_on_retry(_vars: dict[str, object]) -> str:
        attempt_counter["n"] += 1
        bad_url = attempt_counter["n"] == 1
        return json.dumps(
            {
                "title": article.title,
                "summary": "Qwen 2.5 Coder 32B đạt điểm 92.7 trên HumanEval với ngữ cảnh 128K.",
                "key_takeaways": ["Đạt 92.7 trên HumanEval, hỗ trợ ngữ cảnh 128K."],
                "reader_content": article.raw_content,
                "category": "ai_models",
                "cited_url": "https://wrong-hallucinated.test/post" if bad_url else article.source_url,
            },
            ensure_ascii=False,
        )

    curator_a = DigestCuratorGraph(router_a, max_revisions=1)
    assert isinstance(router_a.llm, StubProvider)
    router_a.llm.register_rule("digest_maker", maker_fix_on_retry)
    state_a = await curator_a.curate_article(article)
    assert attempt_counter["n"] == 2
    assert state_a["approved"] is True
    assert state_a["grounded"] is True
    assert state_a["revision_count"] == 1

    # Case B: Persistent fabricated claim & external URL -> rejected cleanly after max 1 revision
    router_b = LLMRouter.from_settings(Settings(llm_provider="stub"))
    drop_calls = {"n": 0}

    def maker_always_hallucinates(_vars: dict[str, object]) -> str:
        drop_calls["n"] += 1
        return json.dumps(
            {
                "title": article.title,
                "summary": "Qwen 2.5 Coder 32B tăng tốc 99x theo báo cáo tại https://fake-leak.invalid/x.",
                "key_takeaways": ["Tăng tốc 99x chưa từng có."],
                "reader_content": article.raw_content,
                "category": "ai_models",
                "cited_url": article.source_url,
            },
            ensure_ascii=False,
        )

    curator_b = DigestCuratorGraph(router_b, max_revisions=1)
    assert isinstance(router_b.llm, StubProvider)
    router_b.llm.register_rule("digest_maker", maker_always_hallucinates)
    state_b = await curator_b.curate_article(article)
    assert drop_calls["n"] == 2  # initial + 1 revision, never loops beyond max_revisions=1
    assert state_b["approved"] is False
    assert state_b["grounded"] is False
    assert len(state_b["issues"]) >= 1

    # Sanity check classifier never flags normal engineering titles with "Deadlocks" / "Dead-Letter"
    is_drama, _ = classify_drama_clickbait(
        "Avoiding Deadlocks and Dead-Letter Queues in PostgreSQL",
        "Proper index locking prevents deadlock retries under concurrent load.",
    )
    assert is_drama is False
