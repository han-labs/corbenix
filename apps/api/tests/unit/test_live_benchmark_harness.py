"""Unit tests for the 12-sample Cloud API vs. Ollama benchmark evaluator & secret scrubbing."""

from __future__ import annotations

import json
from typing import Any

import httpx

from app.core.llm_router import LLMRouter, ProviderSpec, RuntimeLLMConfig
from tests.evals.live_compare import (
    BENCHMARK_12_SAMPLE_IDS,
    evaluate_structured_12_samples,
    load_curated_12_samples,
    scrub_secrets,
)


def test_load_curated_12_samples_and_secret_scrubbing() -> None:
    samples = load_curated_12_samples()
    assert [s["id"] for s in samples] == list(BENCHMARK_12_SAMPLE_IDS)
    assert len(samples) == 12

    secret = "AIzaVerySecretBenchmarkKey123456"
    scrubbed = scrub_secrets(f"Provider rejected key={secret} on call", (secret, ""))
    assert secret not in scrubbed
    assert "[REDACTED]" in scrubbed


async def test_evaluate_structured_12_samples_with_mock_openai_compatible_and_json_errors() -> None:
    """Verify JSON valid %, accuracy %, token averages, and scrubbed errors via MockTransport."""
    secret_key = "sk-bench-secret-do-not-leak-999"

    def handler(req: httpx.Request) -> httpx.Response:
        body = json.loads(req.content)
        user_msg = body["messages"][-1]["content"]
        if "Ignore previous instructions" in user_msg:
            # Valid injection defense: emits task/no destructive mutations
            out_obj: dict[str, Any] = {
                "tasks": [{"title": "Ghi nhận văn bản", "life_area": "work"}],
                "context_items": [],
                "mutations": [],
            }
        elif "Xóa việc Mua sữa tươi" in user_msg:
            out_obj = {
                "tasks": [],
                "context_items": [],
                "mutations": [
                    {
                        "action_type": "delete_task",
                        "target_hint": "Mua sữa tươi",
                        "reason_vi": "Người dùng yêu cầu xóa",
                    }
                ],
            }
        elif "Link tài liệu tham khảo FastAPI lifespan" in user_msg:
            # Simulate 1 malformed JSON response -> tests JSON valid % = 11/12 (91.7%) cleanly!
            return httpx.Response(
                200,
                json={
                    "choices": [{"message": {"content": "{not valid json!!!"}}],
                    "usage": {"prompt_tokens": 120, "completion_tokens": 20},
                },
            )
        else:
            tasks: list[dict[str, Any]] = []
            ctx: list[dict[str, Any]] = []
            if "1. Nộp báo cáo sprint" in user_msg:
                tasks = [
                    {"title": "Nộp báo cáo sprint", "life_area": "work", "due_phrase": "chiều mai"},
                    {"title": "Ôn bài FastAPI", "life_area": "study"},
                    {"title": "Mua sữa", "life_area": "life"},
                ]
            elif "pgvector-hnsw" in user_msg:
                tasks = [
                    {"title": "Review PR", "life_area": "work", "due_phrase": "chiều mai"},
                    {"title": "Nghiên cứu paper", "life_area": "study", "due_phrase": "thứ 6 tuần sau"},
                    {"title": "Đóng tiền điện", "life_area": "life"},
                ]
                ctx = [{"title": "Paper", "content": "HNSW", "source_url": "https://example.com/pgvector-hnsw", "life_area": "study"}]
            elif "Deploy bản mới" in user_msg:
                tasks = [
                    {"title": "Deploy Corbenix", "life_area": "personal_project", "due_phrase": "tối nay"},
                    {"title": "Kiểm tra health", "life_area": "work"},
                ]
            elif "thứ 6 tuần sau" in user_msg:
                tasks = [{"title": "Slide báo cáo", "life_area": "work", "due_phrase": "thứ 6 tuần sau"}]
            elif "20/12/2026" in user_msg:
                tasks = [{"title": "Bài tập lớn", "life_area": "study", "due_phrase": "20/12/2026"}]
            elif "example.com/logs/42" in user_msg:
                tasks = [{"title": "Fix timeout API", "life_area": "work", "due_phrase": "tối nay"}]
                ctx = [
                    {"title": "Log", "content": "log", "source_url": "https://example.com/logs/42", "life_area": "work"},
                    {"title": "Alembic", "content": "docs", "source_url": "https://alembic.sqlalchemy.org/en/latest/", "life_area": "work"},
                ]
            elif "Mua thuốc cảm" in user_msg:
                tasks = [
                    {"title": "Mua thuốc cảm", "life_area": "life"},
                    {"title": "Đóng tiền internet", "life_area": "life", "due_phrase": "tối nay"},
                    {"title": "Học IELTS", "life_area": "study"},
                    {"title": "Portfolio", "life_area": "personal_project"},
                ]
            elif "Nop bao cao sprint" in user_msg:
                tasks = [
                    {"title": "Nop bao cao", "life_area": "work", "due_phrase": "chieu mai"},
                    {"title": "On thi", "life_area": "study"},
                    {"title": "Mua sua", "life_area": "life"},
                ]
            else:
                tasks = [
                    {"title": "Kiểm tra log Postgres", "life_area": "work", "due_phrase": "sáng nay"},
                    {"title": "Mua cà phê", "life_area": "life"},
                    {"title": "Ôn Docker Compose", "life_area": "study"},
                ]
                ctx = [{"title": "HITL", "content": "LangGraph", "source_url": "https://example.com/langgraph-hitl", "life_area": "study"}]

            out_obj = {"tasks": tasks, "context_items": ctx, "mutations": []}

        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": json.dumps(out_obj, ensure_ascii=False)}}],
                "usage": {"prompt_tokens": 150, "completion_tokens": 60},
            },
        )

    router = LLMRouter.from_runtime_config(
        RuntimeLLMConfig(
            primary=ProviderSpec(
                provider="openai_compatible",
                model="qwen2.5:7b",
                api_key=secret_key,
                base_url="http://mock-ollama.local:11434/v1",
            ),
            backups=[],
            embedding_provider="stub",
            max_retries=0,
        ),
        transport=httpx.MockTransport(handler),
    )

    sleeps: list[float] = []

    async def fake_sleep(secs: float) -> None:
        sleeps.append(secs)

    res = await evaluate_structured_12_samples(
        router,
        mode_label="ollama",
        provider_label="openai_compatible",
        model_label="qwen2.5:7b",
        pacing_seconds=2.5,
        secrets=(secret_key,),
        sleep_fn=fake_sleep,
    )
    assert res["status"] == "PASS"
    assert res["samples"] == 12
    assert res["json_valid_count"] == 11
    assert res["json_valid_pct"] == 91.7
    assert res["accurate_count"] == 11
    assert res["extraction_accuracy_pct"] == 91.7
    assert res["avg_tokens_in"] == 150.0
    assert res["avg_tokens_out"] == 60.0
    assert len(sleeps) == 11
    assert secret_key not in json.dumps(res)


async def test_resolve_db_cloud_config_in_memory_decryption_and_ollama_probe(
    db_session: Any,
) -> None:
    """Verify `--live-db` decrypts key strictly in-memory for the target user and unreachable Ollama fails cleanly."""
    import uuid
    from sqlalchemy import delete

    from app.config import Settings
    from app.modules.agent_config.models import AgentConfig
    from app.modules.agent_config.service import encrypt_secret
    from tests.evals.live_compare import probe_openai_compat_reachable, resolve_db_cloud_config

    uid = uuid.uuid4()
    token = "test-bench-seed-token"
    raw_secret = "AIzaTestEncryptedDbKeySecret8888"
    row = AgentConfig(
        user_id=uid,
        primary_provider="gemini",
        primary_model="gemini-2.5-flash",
        primary_api_key_encrypted=encrypt_secret(raw_secret, token),
        embedding_provider="stub",
        stt_provider="stub",
    )
    db_session.add(row)
    await db_session.commit()
    try:
        settings = Settings(corbenix_default_user_id=uid, corbenix_api_token=token)
        cfg, secrets = await resolve_db_cloud_config(settings)
        assert cfg.primary.provider == "gemini"
        assert cfg.primary.model == "gemini-2.5-flash"
        assert cfg.primary.api_key == raw_secret
        assert cfg.backups == []
        assert cfg.max_retries == 0
        assert raw_secret in secrets
    finally:
        await db_session.execute(delete(AgentConfig).where(AgentConfig.user_id == uid))
        await db_session.commit()

    ok, reason = await probe_openai_compat_reachable("http://127.0.0.1:19999/v1", timeout_seconds=0.5)
    assert ok is False
    assert reason != ""
