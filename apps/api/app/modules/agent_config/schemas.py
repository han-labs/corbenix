"""Pydantic v2 schemas for Agent Config, Backup Failover, and Connection Testing (Contract v1.1)."""

from datetime import datetime
import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.modules.memory.schemas import validate_http_url

ProviderLiteral = Literal["gemini", "groq", "openrouter", "openai_compatible", "stub"]
SttProviderLiteral = Literal["groq", "stub"]
EmbeddingProviderLiteral = Literal["gemini", "stub"]
ResponseStyleLiteral = Literal["concise", "balanced", "detailed"]
LanguageLiteral = Literal["vi", "en"]
IntegrationCategoryLiteral = Literal["core", "channel", "tool"]
IntegrationPhaseLiteral = Literal["active", "beta", "phase2_ready"]
_HHMM_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


class ToolIntegrationItem(BaseModel):
    """Toggleable assistant capability/channel item persisted on `agent_configs.tool_integrations`."""

    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=120)
    category: IntegrationCategoryLiteral
    description: str = Field(default="", max_length=240)
    enabled: bool = True
    phase_status: IntegrationPhaseLiteral = "active"
    endpoint_url: str | None = Field(default=None, max_length=512)

    @field_validator("id", "name")
    @classmethod
    def _non_blank_str(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be blank.")
        return cleaned

    @field_validator("endpoint_url")
    @classmethod
    def _validate_endpoint_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)


def _validate_hhmm(value: str | None) -> str | None:
    if value is None:
        return None
    trimmed = value.strip()
    if not _HHMM_RE.match(trimmed):
        raise ValueError("Thời gian phải có định dạng HH:MM hợp lệ (00:00 - 23:59).")
    return trimmed


class BackupProviderItemResponse(BaseModel):
    """Masked backup provider entry returned to Web UI."""

    id: str
    provider: ProviderLiteral
    model: str
    base_url: str | None = None
    api_key_masked: str | None = None
    has_api_key: bool
    enabled: bool = True
    priority: int = 1


class BackupProviderInput(BaseModel):
    """Backup provider entry accepted on `PUT /api/v1/agent-config`."""

    id: str | None = Field(default=None, max_length=64)
    provider: ProviderLiteral
    model: str = Field(min_length=1, max_length=128)
    base_url: str | None = Field(default=None, max_length=512)
    api_key: str | None = Field(default=None, max_length=512)
    enabled: bool = True
    priority: int = Field(default=1, ge=1, le=100)

    @field_validator("model")
    @classmethod
    def _clean_model(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Model name must not be blank.")
        return cleaned

    @field_validator("base_url")
    @classmethod
    def _clean_base_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)


class AgentConfigResponse(BaseModel):
    """Complete masked Agent configuration matching Contract v1.1."""

    primary_provider: ProviderLiteral
    primary_model: str
    primary_base_url: str | None = None
    primary_api_key_masked: str | None = None
    has_primary_api_key: bool

    backup_providers: list[BackupProviderItemResponse] = Field(default_factory=list)

    stt_provider: SttProviderLiteral
    stt_model: str
    stt_api_key_masked: str | None = None
    has_stt_api_key: bool

    embedding_provider: EmbeddingProviderLiteral
    embedding_model: str

    temperature: float
    timeout_seconds: int
    max_retries: int
    response_style: ResponseStyleLiteral
    language: LanguageLiteral

    require_hitl_for_mutations: bool
    auto_extract_brain_dump: bool
    auto_generate_first_step: bool

    overload_threshold: int
    stale_days_threshold: int
    morning_briefing_time: str
    evening_wrapup_time: str
    monthly_budget_usd: float
    custom_instructions: str
    telegram_enabled: bool
    telegram_bot_token_masked: str | None = None
    has_telegram_bot_token: bool
    telegram_chat_id: str | None = None
    tool_integrations: list[ToolIntegrationItem] = Field(default_factory=list)
    updated_at: datetime


class AgentConfigUpdateRequest(BaseModel):
    """Update payload for `PUT /api/v1/agent-config`. Omitted/`null` keys preserve stored secrets."""

    primary_provider: ProviderLiteral | None = None
    primary_model: str | None = Field(default=None, min_length=1, max_length=128)
    primary_base_url: str | None = Field(default=None, max_length=512)
    primary_api_key: str | None = Field(default=None, max_length=512)

    backup_providers: list[BackupProviderInput] | None = None

    stt_provider: SttProviderLiteral | None = None
    stt_model: str | None = Field(default=None, min_length=1, max_length=128)
    stt_api_key: str | None = Field(default=None, max_length=512)

    embedding_provider: EmbeddingProviderLiteral | None = None
    embedding_model: str | None = Field(default=None, min_length=1, max_length=128)

    temperature: float | None = Field(default=None, ge=0.0, le=1.0)
    timeout_seconds: int | None = Field(default=None, ge=5, le=120)
    max_retries: int | None = Field(default=None, ge=0, le=3)
    response_style: ResponseStyleLiteral | None = None
    language: LanguageLiteral | None = None

    require_hitl_for_mutations: bool | None = None
    auto_extract_brain_dump: bool | None = None
    auto_generate_first_step: bool | None = None

    overload_threshold: int | None = Field(default=None, ge=2, le=10)
    stale_days_threshold: int | None = Field(default=None, ge=1, le=30)
    morning_briefing_time: str | None = None
    evening_wrapup_time: str | None = None
    monthly_budget_usd: float | None = Field(default=None, ge=0.5, le=500.0)
    custom_instructions: str | None = Field(default=None, max_length=2000)
    telegram_enabled: bool | None = None
    telegram_bot_token: str | None = Field(default=None, max_length=512)
    telegram_chat_id: str | None = Field(default=None, max_length=64)
    tool_integrations: list[ToolIntegrationItem] | None = None

    @field_validator("primary_base_url")
    @classmethod
    def _validate_base_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)

    @field_validator("morning_briefing_time", "evening_wrapup_time")
    @classmethod
    def _validate_time(cls, value: str | None) -> str | None:
        return _validate_hhmm(value)

    @field_validator("primary_model", "stt_model", "embedding_model")
    @classmethod
    def _non_blank_model(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Model name must not be blank.")
        return cleaned


class TestConnectionRequest(BaseModel):
    """Payload for `POST /api/v1/agent-config/test-connection`."""

    provider: ProviderLiteral
    model: str = Field(min_length=1, max_length=128)
    base_url: str | None = Field(default=None, max_length=512)
    api_key: str | None = Field(default=None, max_length=512)
    backup_id: str | None = Field(default=None, max_length=64)
    slot: Literal["primary", "stt", "backup", "embedding"] | None = None

    @field_validator("base_url")
    @classmethod
    def _validate_base_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)


class TestConnectionResponse(BaseModel):
    """Connection test outcome returned to Web UI."""

    ok: bool
    provider: str
    model: str
    latency_ms: int
    message: str


class SandboxTestRequest(BaseModel):
    """Quick 1-turn interactive test payload for `POST /api/v1/agent-config/sandbox-test`."""

    prompt: str = Field(min_length=1, max_length=500)

    @field_validator("prompt")
    @classmethod
    def _non_blank_prompt(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Prompt thử nghiệm không được để trống.")
        return trimmed


class SandboxTestResponse(BaseModel):
    """1-turn sandbox reply returned to Web UI."""

    ok: bool
    provider: str
    model: str
    latency_ms: int
    reply_text: str


class TelegramTestRequest(BaseModel):
    """Payload for `POST /api/v1/agent-config/test-telegram`."""

    bot_token: str | None = Field(default=None, max_length=512)
    chat_id: str | None = Field(default=None, max_length=64)


class TelegramTestResponse(BaseModel):
    """Telegram bot verification outcome returned to Web UI without raw secret leakage."""

    ok: bool
    bot_username: str | None = None
    latency_ms: int
    message: str
