"""Application configuration loaded from environment variables."""

from functools import lru_cache
import uuid

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for the Corbenix Modular Monolith API."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_version: str = "1.0"

    database_url: str = (
        "postgresql+asyncpg://corbenix:corbenix_local_dev@postgres:5432/corbenix"
    )
    corbenix_api_token: str = "change-me-local-dev-token"
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    )
    corbenix_default_user_id: uuid.UUID = uuid.UUID(
        "00000000-0000-0000-0000-000000000001"
    )

    media_root: str = "/data/media"
    timezone: str = "Asia/Ho_Chi_Minh"

    morning_briefing_hour: int = 8
    morning_briefing_minute: int = 0
    evening_wrapup_hour: int = 21
    evening_wrapup_minute: int = 30
    digest_hour: int = 12
    digest_minute: int = 30
    audio_retention_days: int = 7
    approval_ttl_hours: int = 24
    watchdog_stalled_minutes: int = 8

    llm_provider: str = "stub"
    embedding_provider: str = "stub"
    stt_provider: str = "stub"
    embedding_dimensions: int = Field(default=768, ge=1)

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "text-embedding-004"

    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    groq_whisper_model: str = "whisper-large-v3"

    openrouter_api_key: str = ""
    openrouter_model: str = "google/gemini-2.0-flash-001"

    monthly_budget_usd: float = 5.0

    telegram_bot_token: str = ""
    telegram_allowed_user_id: str = ""
    telegram_allowed_chat_id: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated CORS origins cleanly."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
