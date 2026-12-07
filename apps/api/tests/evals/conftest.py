"""Pytest configuration and `--live` provider resolution for Corbenix evals."""

from dataclasses import dataclass
import pytest

from app.config import Settings, get_settings


def pytest_addoption(parser: pytest.Parser) -> None:
    """Register `--live` flag for on-demand real Gemini/Groq provider evaluations."""
    parser.addoption(
        "--live",
        action="store_true",
        default=False,
        help="Run evaluation suite against live configured LLM/embedding providers instead of StubProvider.",
    )


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers",
        "live: evaluation test running against real external LLM/embedding providers when --live is passed.",
    )


@dataclass(frozen=True)
class LiveEvalResolution:
    mode: str  # "offline_stub" | "live" | "skipped_missing_keys"
    settings: Settings
    reason: str


def resolve_eval_settings(use_live: bool, base_settings: Settings | None = None) -> LiveEvalResolution:
    """Resolve settings cleanly for offline StubProvider vs `--live` provider execution."""
    cfg = base_settings or get_settings()
    if not use_live:
        offline_cfg = cfg.model_copy(
            update={
                "llm_provider": "stub",
                "embedding_provider": "stub",
                "stt_provider": "stub",
                "telegram_bot_token": "",
            }
        )
        return LiveEvalResolution(
            mode="offline_stub",
            settings=offline_cfg,
            reason="Offline deterministic rule-based StubProvider (zero external cost).",
        )

    provider = cfg.llm_provider.strip().lower()
    target_llm = "gemini" if provider == "stub" else provider
    key_map = {
        "gemini": cfg.gemini_api_key.strip(),
        "groq": cfg.groq_api_key.strip(),
        "openrouter": cfg.openrouter_api_key.strip(),
    }
    has_llm_key = bool(key_map.get(target_llm))
    has_embed_key = bool(cfg.gemini_api_key.strip())

    if not has_llm_key or not has_embed_key:
        return LiveEvalResolution(
            mode="skipped_missing_keys",
            settings=cfg,
            reason=(
                "LIVE_SKIPPED: Missing GEMINI_API_KEY (or configured provider API key) in .env; "
                "live evaluation NOT_RUN (no fabricated results)."
            ),
        )

    live_cfg = cfg.model_copy(
        update={
            "llm_provider": target_llm,
            "embedding_provider": "gemini",
            "telegram_bot_token": "",
        }
    )
    return LiveEvalResolution(
        mode="live",
        settings=live_cfg,
        reason=f"Live evaluation against provider={target_llm}, embedder=gemini.",
    )


@pytest.fixture
def eval_resolution(request: pytest.FixtureRequest) -> LiveEvalResolution:
    use_live = bool(request.config.getoption("--live"))
    return resolve_eval_settings(use_live)
