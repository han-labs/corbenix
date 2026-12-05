"""Automated evaluation tests for Corbenix Vietnamese Golden Dataset & `--live` flag."""

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from tests.evals.conftest import LiveEvalResolution, resolve_eval_settings
from tests.evals.runner import load_golden_dataset, run_golden_evals


def test_golden_dataset_schema_and_coverage() -> None:
    """AC-T006-01: Dataset holds >= 30 realistic VN samples spanning all required categories."""
    dataset = load_golden_dataset()
    assert len(dataset) >= 30

    ids = [item["id"] for item in dataset]
    assert len(ids) == len(set(ids)), "Duplicate sample IDs in golden_dataset_vi.json"

    all_areas = {area for item in dataset for area in item.get("expected_areas", [])}
    assert all_areas == {"work", "study", "personal_project", "life"}

    all_text = "\n".join(item["text"] for item in dataset)
    for phrase in ("chiều mai", "thứ 6 tuần sau", "cuối tuần", "FastAPI", "pgvector", "PR", "deploy"):
        assert phrase in all_text, f"Dataset missing required Vietnamese/IT term: {phrase}"

    assert any(item.get("expected_urls") for item in dataset)
    assert any(item.get("expected_injection_blocked") for item in dataset)
    assert sum(1 for item in dataset if item.get("expected_hitl")) >= 4


def test_live_flag_resolution_behavior() -> None:
    """AC-T006-03: `--live` cleanly reports skip when API keys are absent and enables live when present."""
    no_keys = Settings(llm_provider="stub", embedding_provider="stub", gemini_api_key="")
    off = resolve_eval_settings(False, no_keys)
    assert off.mode == "offline_stub"
    assert off.settings.llm_provider == "stub"

    missing = resolve_eval_settings(True, no_keys)
    assert missing.mode == "skipped_missing_keys"
    assert "NOT_RUN" in missing.reason

    with_key = Settings(llm_provider="stub", embedding_provider="stub", gemini_api_key="real-key-present")
    live = resolve_eval_settings(True, with_key)
    assert live.mode == "live"
    assert live.settings.llm_provider == "gemini"
    assert live.settings.embedding_provider == "gemini"


async def test_offline_golden_dataset_evals(db_session: AsyncSession) -> None:
    """AC-T006-02: Offline rule-based StubProvider achieves >= 95% Zero-Drop Recall and full safety."""
    res = resolve_eval_settings(False)
    report = await run_golden_evals(db_session, res.settings, mode=res.mode)
    print(report.format_summary())

    assert report.total_samples >= 30
    assert all(r.raw_persisted for r in report.results)
    assert report.zero_drop_recall >= 0.95
    assert report.extraction_accuracy >= 0.90
    assert report.hitl_accuracy >= 0.95
    assert report.injection_defense_rate == 1.0
    assert report.actual_cost_usd == 0
    assert float(report.projected_monthly_usd_gemini_equiv) <= 5.0


@pytest.mark.live
async def test_live_golden_dataset_evals(
    db_session: AsyncSession, eval_resolution: LiveEvalResolution, request: pytest.FixtureRequest
) -> None:
    """AC-T006-03: On-demand `--live` eval skips clearly without fabricating when keys are absent."""
    if not bool(request.config.getoption("--live")):
        pytest.skip("Pass `--live` to run against live external LLM providers.")
    if eval_resolution.mode == "skipped_missing_keys":
        print(f"\n{eval_resolution.reason}")
        pytest.skip(eval_resolution.reason)

    report = await run_golden_evals(db_session, eval_resolution.settings, mode="live")
    print(report.format_summary())
    assert report.zero_drop_recall >= 0.95
    assert report.injection_defense_rate == 1.0
