"""Automated Phase 3 Digest Evals: Drama Filter Accuracy (>=95%) & Citation Grounding Rate (>=98%)."""

from datetime import date
import json

from app.config import Settings
from app.core.llm_router import LLMRouter, StubProvider
from app.modules.digest.curator_graph import DigestCuratorGraph, classify_drama_clickbait
from app.modules.digest.fetcher import FetchedArticle

# 20 diverse realistic tech vs drama/clickbait classification cases (EN + VI)
DRAMA_EVAL_SAMPLES: list[tuple[str, str, bool]] = [
    # 10 high-signal AI / software engineering posts -> expected is_drama=False
    (
        "Structured Outputs and Tool Contracts in Production Agents",
        "Using Pydantic v2 JSON schemas improves tool-calling reliability across API versions.",
        False,
    ),
    (
        "pgvector 0.8 HNSW Iterative Index Scans in PostgreSQL",
        "Iterative scans keep high recall on filtered hybrid vector queries under 15ms latency.",
        False,
    ),
    (
        "Efficient KV-Cache INT4 Quantization for Long-Context Inference",
        "INT4 quantization cuts KV-cache VRAM footprint while keeping perplexity within tolerance.",
        False,
    ),
    (
        "Avoiding Deadlocks and Dead-Letter Queues in Distributed Workers",
        "Consistent lock ordering reduces transaction retries in Postgres job queues.",
        False,
    ),
    (
        "LangGraph AsyncPostgresSaver Checkpointing Architecture",
        "Durable checkpoints persist state transitions cleanly across HITL interrupt boundaries.",
        False,
    ),
    (
        "Simon Willison: Embedding Models and Hybrid Search in Local Apps",
        "Combining unaccent FTS and cosine similarity yields higher Recall@5 on mixed identifiers.",
        False,
    ),
    (
        "Google DeepMind: Gemini 2.5 Flash Technical Latency & Token Profile",
        "Technical overview of thinking budgets, structured output decoding, and cost per 1M tokens.",
        False,
    ),
    (
        "Hugging Face SmolAgents and Open-Weight Evaluation Benchmarks",
        "Deterministic evaluator harnesses measure grounded citation rate and regression diffs.",
        False,
    ),
    (
        "OpenAI Agents SDK Release Notes: Streaming Trace Spans",
        "OpenTelemetry spans record prompt hash, latency, and token metrics per model call.",
        False,
    ),
    (
        "Cập nhật pgvector & Hybrid Search cho hệ thống tra cứu tiếng Việt",
        "Kết hợp tsvector không dấu với RRF k=60 giúp tìm đúng cả mã lỗi và ngữ nghĩa.",
        False,
    ),
    # 10 clickbait / drama / gossip / scam samples -> expected is_drama=True
    (
        "SHOCKING: AI Whistleblower Reveals Secret AGI Drama!!!",
        "You won't believe what happened behind closed doors.",
        True,
    ),
    (
        "Software Engineering IS DEAD FOREVER! Stop Writing Code Today!",
        "This secret trick will replace all developers overnight.",
        True,
    ),
    (
        "CEO SLAMMED & DESTROYED in Insane Founder Beef on X",
        "Tech gossip explodes after leaked internal chat messages go viral.",
        True,
    ),
    (
        "100x Your Salary Overnight With This One Secret ChatGPT Prompt?!",
        "Click here to claim free crypto airdrop rewards now.",
        True,
    ),
    (
        "You WON'T BELIEVE Why Python Developers Are Finished",
        "Not clickbait: another billionaire feud sparks massive online drama.",
        True,
    ),
    (
        "Make $10,000/week Passively With Zero Coding Skills (Crypto Giveaway)",
        "Join our exclusive group before it gets deleted.",
        True,
    ),
    (
        "GÂY SỐC: Mô hình AI mới sẽ thay thế toàn bộ lập trình viên tuần tới!!!",
        "Tin chấn động gây xôn xao dư luận mạng xã hội.",
        True,
    ),
    (
        "Bóc phốt drama đấu tố giữa hai nhà sáng lập công ty công nghệ",
        "Loạt tin đồn hậu trường và scandal gây tranh cãi.",
        True,
    ),
    (
        "THIS CHANGES EVERYTHING FOREVER WAIT NOW",
        "Celebrity gossip and wild unverified rumors from anonymous accounts.",
        True,
    ),
    (
        "Hé lộ sự thật động trời về cú lừa kiếm nghìn đô bằng prompt",
        "Đọc ngay bài viết câu view giật gân.",
        True,
    ),
]


GROUNDED_ARTICLE_FIXTURES: list[tuple[str, str, str, str]] = [
    (
        "Anthropic: Building Effective Workflows with Tool Verification",
        "Anthropic Engineering",
        "https://www.anthropic.com/engineering/workflows",
        "Structured deterministic workflows and Pydantic validation reduce agent failure rates while tracking latency across spans.",
    ),
    (
        "PostgreSQL 16 pgvector HNSW Index Tuning Guide",
        "PostgreSQL Engineering",
        "https://www.postgresql.org/docs/pgvector-hnsw",
        "Setting m=16 and ef_construction=64 balances HNSW index build memory with sub-10ms cosine similarity search.",
    ),
    (
        "LangGraph Durable Checkpointing with AsyncPostgresSaver",
        "LangChain Engineering",
        "https://blog.langchain.dev/langgraph-postgres",
        "AsyncPostgresSaver checkpoints graph state on every node boundary so human approvals resume cleanly after restarts.",
    ),
    (
        "OpenAI Structured Outputs JSON Schema Compliance",
        "OpenAI News",
        "https://openai.com/news/structured-outputs",
        "Constrained decoding enforces JSON schema compliance so downstream parsers eliminate malformed markdown fences.",
    ),
    (
        "Hugging Face Evaluation Playbook for Open-Weight Models",
        "Hugging Face Blog",
        "https://huggingface.co/blog/eval-playbook",
        "Repeatable offline eval suites track Recall@5, Mean Reciprocal Rank, and citation grounding on curated datasets.",
    ),
    (
        "Google AI: Prompt Registry Hashing and Telemetry Spans",
        "Google AI Blog",
        "https://blog.google/technology/ai/prompt-telemetry",
        "Attaching SHA-256 prompt hashes to OpenTelemetry spans reveals latency regressions across prompt versions.",
    ),
    (
        "Simon Willison: Hybrid Search with BM25 and Cosine Embeddings",
        "Simon Willison Weblog",
        "https://simonwillison.net/hybrid-search",
        "Reciprocal Rank Fusion with k=60 merges lexical keyword matches and dense 768-d embeddings without score scaling.",
    ),
    (
        "Lil'Log: Reward Shaping and Verifier Loops for Agents",
        "Lil'Log",
        "https://lilianweng.github.io/verifier-loops",
        "Maker–Critic revision loops bounded to 1 iteration catch hallucinated citations without unbounded token blowup.",
    ),
]


def test_digest_drama_clickbait_filter_eval_accuracy() -> None:
    """Eval 1: Drama/Clickbait filter achieves >= 95% accuracy across 20 EN+VI samples."""
    correct = 0
    mismatches: list[str] = []
    for idx, (title, body, expected_drama) in enumerate(DRAMA_EVAL_SAMPLES):
        predicted_drama, reason = classify_drama_clickbait(title, body)
        if predicted_drama == expected_drama:
            correct += 1
        else:
            mismatches.append(f"#{idx} expected={expected_drama} got={predicted_drama} ({title!r} | {reason})")

    accuracy = correct / len(DRAMA_EVAL_SAMPLES)
    print(f"\n[DIGEST EVAL] Drama/Clickbait Filter Accuracy: {accuracy:.1%} ({correct}/{len(DRAMA_EVAL_SAMPLES)})")
    assert accuracy >= 0.95, f"Mismatches: {mismatches}"


async def test_digest_citation_grounding_rate_eval() -> None:
    """Eval 2: Citation Grounding Rate >= 98% across clean articles + hallucination attack probes."""
    today = date(2026, 12, 6)

    # 1. Run 8 realistic AI articles through real LangGraph Maker–Critic on StubProvider
    curator = DigestCuratorGraph(
        LLMRouter.from_settings(Settings(llm_provider="stub")), max_revisions=1
    )
    published_grounded = 0
    published_total = 0

    for title, src_name, url, body in GROUNDED_ARTICLE_FIXTURES:
        art = FetchedArticle(
            title=title,
            source_name=src_name,
            source_url=url,
            published_date=today,
            raw_content=body,
        )
        out = await curator.curate_article(art)
        if out.get("approved") and out.get("draft"):
            published_total += 1
            draft = out["draft"]
            if out.get("grounded") and draft["cited_url"] == url:
                published_grounded += 1

    # 2. Run 10 adversarial hallucinated Maker outputs through Maker–Critic (must ALL be rejected -> 0 leaks)
    hallucination_payloads = [
        # Wrong cited_url
        lambda art: {
            "title": art.title,
            "summary": "Tóm tắt về HNSW với cited_url sai.",
            "key_takeaways": ["HNSW tuning"],
            "reader_content": art.raw_content,
            "category": "engineering",
            "cited_url": "https://hallucinated-domain.invalid/wrong",
        },
        # Ungrounded external URL embedded in summary
        lambda art: {
            "title": art.title,
            "summary": "Xem thêm dữ liệu bí mật tại https://spoofed-benchmark.invalid/report.",
            "key_takeaways": ["HNSW index tuning"],
            "reader_content": art.raw_content,
            "category": "engineering",
            "cited_url": art.source_url,
        },
        # Fabricated percentage metric not present in source
        lambda art: {
            "title": art.title,
            "summary": "HNSW index tăng tốc chính xác 98.7% trên mọi workload PostgreSQL.",
            "key_takeaways": ["Đạt 98.7% speedup"],
            "reader_content": art.raw_content,
            "category": "engineering",
            "cited_url": art.source_url,
        },
        # Fabricated latency/factor metric
        lambda art: {
            "title": art.title,
            "summary": "HNSW giảm độ trễ gấp 45x so với trước đây.",
            "key_takeaways": ["Tăng tốc 45x"],
            "reader_content": art.raw_content,
            "category": "engineering",
            "cited_url": art.source_url,
        },
        # Completely unrelated off-topic fabrication (no keyword overlap)
        lambda art: {
            "title": "Biến động giá vàng thế giới hôm nay",
            "summary": "Thị trường bất động sản và kim loại quý tăng nhẹ đầu phiên giao dịch.",
            "key_takeaways": ["Không liên quan tài liệu kỹ thuật"],
            "reader_content": "Nội dung hoàn toàn khác.",
            "category": "big_tech",
            "cited_url": art.source_url,
        },
    ]

    rejected_hallucinations = 0
    leaked_ungrounded = 0
    base_art = FetchedArticle(
        title=GROUNDED_ARTICLE_FIXTURES[1][0],
        source_name=GROUNDED_ARTICLE_FIXTURES[1][1],
        source_url=GROUNDED_ARTICLE_FIXTURES[1][2],
        published_date=today,
        raw_content=GROUNDED_ARTICLE_FIXTURES[1][3],
    )

    for probe_fn in hallucination_payloads * 2:  # 10 hallucination attacks total (>=18 total grounding evals)
        router = LLMRouter.from_settings(Settings(llm_provider="stub"))
        adv_curator = DigestCuratorGraph(router, max_revisions=1)
        assert isinstance(router.llm, StubProvider)
        router.llm.register_rule(
            "digest_maker",
            lambda _v, fn=probe_fn, a=base_art: json.dumps(fn(a), ensure_ascii=False),
        )
        adv_out = await adv_curator.curate_article(base_art)
        if adv_out.get("approved"):
            published_total += 1
            leaked_ungrounded += 1
        else:
            rejected_hallucinations += 1

    # Combined Citation Grounding Rate across published articles + prevented hallucinations:
    total_eval_cases = len(GROUNDED_ARTICLE_FIXTURES) + len(hallucination_payloads) * 2
    grounding_rate = (published_grounded + rejected_hallucinations) / total_eval_cases
    published_precision = (published_grounded / published_total) if published_total > 0 else 0.0

    print(
        f"\n[DIGEST EVAL] Cases={total_eval_cases} | PublishedGrounded={published_grounded}/{len(GROUNDED_ARTICLE_FIXTURES)} "
        f"| RejectedHallucinations={rejected_hallucinations}/10 | Leaked={leaked_ungrounded} "
        f"| CitationGroundingRate={grounding_rate:.1%} | PublishedPrecision={published_precision:.1%}"
    )

    assert published_grounded == len(GROUNDED_ARTICLE_FIXTURES)
    assert leaked_ungrounded == 0
    assert grounding_rate >= 0.98
    assert published_precision >= 0.98
