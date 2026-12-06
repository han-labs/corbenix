"""Agent config encryption/masking, default seeding, connection tests, and runtime failover builder."""

import base64
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
import hashlib
import hmac
import inspect
import json
import logging
import os
import secrets
import time
import uuid

import httpx
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import (
    EMBEDDING_DIMENSIONS,
    CompletionRequest,
    GeminiProvider,
    LLMRouter,
    LLMRouterError,
    ProviderConfigError,
    ProviderError,
    ProviderSpec,
    RuntimeLLMConfig,
    StubProvider,
    build_provider_from_spec,
)
from app.core.telemetry import TraceContext
from app.modules.agent_config import repository
from app.modules.agent_config.models import AgentConfig
from app.modules.agent_config.schemas import (
    AgentConfigResponse,
    AgentConfigUpdateRequest,
    BackupProviderItemResponse,
    SandboxTestRequest,
    SandboxTestResponse,
    TelegramTestRequest,
    TelegramTestResponse,
    TestConnectionRequest,
    TestConnectionResponse,
    ToolIntegrationItem,
)
from app.modules.telemetry.service import TelemetryService

logger = logging.getLogger(__name__)

TelegramReloadHook = Callable[[], Awaitable[object] | object]
_telegram_reload_hook: TelegramReloadHook | None = None


def set_telegram_reload_hook(hook: TelegramReloadHook | None) -> None:
    """Register async callback reloaded whenever default-user Telegram config changes."""
    global _telegram_reload_hook
    _telegram_reload_hook = hook

logger = logging.getLogger(__name__)

_ENC_PREFIX = "enc:v1:"

DEFAULT_TOOL_INTEGRATIONS: list[dict[str, object]] = [
    {
        "id": "inbox_capture",
        "name": "Tách việc & Ngữ cảnh",
        "category": "core",
        "description": "Phân tách nội dung nhập nhanh thành thẻ công việc và tài liệu.",
        "enabled": True,
        "phase_status": "active",
        "endpoint_url": None,
    },
    {
        "id": "voice_stt",
        "name": "Nhập nhanh bằng giọng nói",
        "category": "tool",
        "description": "Nhận diện giọng nói sang chữ và sẵn sàng kết nối Whisper.",
        "enabled": True,
        "phase_status": "beta",
        "endpoint_url": None,
    },
    {
        "id": "digest_curator",
        "name": "Lọc & Tóm tắt Bảng tin",
        "category": "tool",
        "description": "Lọc bỏ tin giật tít và tóm gọn kiến thức cốt lõi theo ngày.",
        "enabled": True,
        "phase_status": "active",
        "endpoint_url": None,
    },
    {
        "id": "daily_rhythm",
        "name": "Nhắc nhịp sáng / tối",
        "category": "channel",
        "description": "Tổng hợp lịch làm việc và cảnh báo quá tải đầu/cuối ngày.",
        "enabled": True,
        "phase_status": "active",
        "endpoint_url": None,
    },
    {
        "id": "mcp_tools",
        "name": "Công cụ ngoài (MCP / Watcher)",
        "category": "tool",
        "description": "Kết nối công cụ cục bộ và tác nhân nền ở giai đoạn tiếp theo.",
        "enabled": False,
        "phase_status": "phase2_ready",
        "endpoint_url": None,
    },
]


def _default_integrations_copy() -> list[dict[str, object]]:
    return [dict(item) for item in DEFAULT_TOOL_INTEGRATIONS]


def _env_telegram_chat_id(settings: Settings) -> str | None:
    candidate = (
        settings.telegram_allowed_chat_id
        or settings.telegram_allowed_user_id
        or os.environ.get("TELEGRAM_ALLOWED_CHAT_ID", "")
    ).strip()
    return candidate or None


def _redact_secret(text: str, secret: str) -> str:
    if not secret:
        return text
    return text.replace(secret, "***")


def _derive_key(secret_seed: str) -> bytes:
    return hashlib.sha256(f"corbenix-agent-config:{secret_seed}".encode("utf-8")).digest()


def _keystream(key: bytes, nonce: bytes, length: int) -> bytes:
    blocks: list[bytes] = []
    counter = 0
    while sum(len(b) for b in blocks) < length:
        blocks.append(
            hashlib.blake2b(
                nonce + counter.to_bytes(4, "big"),
                key=key,
                digest_size=32,
            ).digest()
        )
        counter += 1
    return b"".join(blocks)[:length]


def encrypt_secret(plaintext: str | None, secret_seed: str) -> str | None:
    """Encrypt an API key using a key derived from `CORBENIX_API_TOKEN`."""
    if not plaintext:
        return None
    data = plaintext.encode("utf-8")
    key = _derive_key(secret_seed)
    nonce = secrets.token_bytes(16)
    stream = _keystream(key, nonce, len(data))
    cipher = bytes(a ^ b for a, b in zip(data, stream))
    tag = hmac.new(key, nonce + cipher, hashlib.sha256).digest()[:16]
    token = base64.urlsafe_b64encode(nonce + tag + cipher).decode("ascii")
    return f"{_ENC_PREFIX}{token}"


def decrypt_secret(stored: str | None, secret_seed: str) -> str | None:
    """Decrypt an API key; returns None cleanly if empty or un-decryptable."""
    if not stored:
        return None
    if not stored.startswith(_ENC_PREFIX):
        return stored
    try:
        raw = base64.urlsafe_b64decode(stored.removeprefix(_ENC_PREFIX).encode("ascii"))
        if len(raw) < 32:
            return None
        nonce, tag, cipher = raw[:16], raw[16:32], raw[32:]
        key = _derive_key(secret_seed)
        expected_tag = hmac.new(key, nonce + cipher, hashlib.sha256).digest()[:16]
        if not hmac.compare_digest(tag, expected_tag):
            return None
        stream = _keystream(key, nonce, len(cipher))
        return bytes(a ^ b for a, b in zip(cipher, stream)).decode("utf-8")
    except Exception:
        return None


def mask_api_key(plaintext: str | None) -> str | None:
    """Return safe masked preview (e.g. `AIza••••9xQ`), never exposing full secret."""
    if not plaintext:
        return None
    trimmed = plaintext.strip()
    if not trimmed:
        return None
    if len(trimmed) <= 6:
        return "••••" + (trimmed[-2:] if len(trimmed) >= 4 else "")
    return f"{trimmed[:4]}••••{trimmed[-3:]}"


def _env_key_for_provider(provider: str, settings: Settings) -> str:
    p = provider.strip().lower()
    if p == "gemini":
        return settings.gemini_api_key.strip()
    if p == "groq":
        return settings.groq_api_key.strip()
    if p == "openrouter":
        return settings.openrouter_api_key.strip()
    return ""


def _default_model_for_provider(provider: str, settings: Settings) -> str:
    p = provider.strip().lower()
    if p == "gemini":
        return settings.gemini_model
    if p == "groq":
        return settings.groq_model
    if p == "openrouter":
        return settings.openrouter_model
    if p == "openai_compatible":
        return "gpt-4o-mini"
    return "stub-rules-v1"


@dataclass(frozen=True)
class PlanningThresholds:
    overload_threshold: int = 3
    stale_days_threshold: int = 5


class AgentConfigService:
    """Manages persisted agent routing config, secret masking, failover, and connection tests."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._session = session
        self._user_id = user_id or self._settings.corbenix_default_user_id
        self._seed = self._settings.corbenix_api_token

    async def get_or_seed_model(self) -> tuple[AgentConfig, bool]:
        row = await repository.get_by_user(self._session, self._user_id)
        if row is not None:
            if not row.tool_integrations:
                row.tool_integrations = _default_integrations_copy()
                await self._session.commit()
                await self._session.refresh(row)
            return row, False

        p_prov = self._settings.llm_provider.strip().lower()
        if p_prov not in ("gemini", "groq", "openrouter", "openai_compatible", "stub"):
            p_prov = "stub"
        p_key = _env_key_for_provider(p_prov, self._settings)

        stt_prov = self._settings.stt_provider.strip().lower()
        if stt_prov not in ("groq", "stub"):
            stt_prov = "stub"
        stt_key = self._settings.groq_api_key.strip() if stt_prov == "groq" else ""

        emb_prov = self._settings.embedding_provider.strip().lower()
        if emb_prov not in ("gemini", "stub"):
            emb_prov = "stub"

        tg_token = self._settings.telegram_bot_token.strip()
        tg_chat_id = _env_telegram_chat_id(self._settings)

        backups: list[dict[str, object]] = []
        if (
            p_prov != "openrouter"
            and p_prov != "stub"
            and self._settings.openrouter_api_key.strip()
        ):
            backups.append(
                {
                    "id": str(uuid.uuid4()),
                    "provider": "openrouter",
                    "model": self._settings.openrouter_model,
                    "base_url": None,
                    "api_key_encrypted": encrypt_secret(
                        self._settings.openrouter_api_key.strip(), self._seed
                    ),
                    "enabled": True,
                    "priority": 1,
                }
            )

        row = AgentConfig(
            user_id=self._user_id,
            primary_provider=p_prov,
            primary_model=_default_model_for_provider(p_prov, self._settings),
            primary_base_url=None,
            primary_api_key_encrypted=encrypt_secret(p_key, self._seed),
            backup_providers=backups,
            stt_provider=stt_prov,
            stt_model=self._settings.groq_whisper_model,
            stt_api_key_encrypted=encrypt_secret(stt_key, self._seed),
            embedding_provider=emb_prov,
            embedding_model=self._settings.gemini_embedding_model,
            temperature=0.2,
            timeout_seconds=25,
            max_retries=1,
            response_style="concise",
            language="vi",
            require_hitl_for_mutations=True,
            auto_extract_brain_dump=True,
            auto_generate_first_step=True,
            overload_threshold=3,
            stale_days_threshold=5,
            morning_briefing_time=(
                f"{self._settings.morning_briefing_hour:02d}:{self._settings.morning_briefing_minute:02d}"
            ),
            evening_wrapup_time=(
                f"{self._settings.evening_wrapup_hour:02d}:{self._settings.evening_wrapup_minute:02d}"
            ),
            monthly_budget_usd=float(self._settings.monthly_budget_usd),
            custom_instructions="",
            telegram_enabled=bool(tg_token),
            telegram_bot_token_encrypted=encrypt_secret(tg_token, self._seed),
            telegram_chat_id=tg_chat_id,
            tool_integrations=_default_integrations_copy(),
        )
        created = await repository.create_config(self._session, row)
        await self._session.commit()
        await self._session.refresh(created)
        return created, True

    def _to_response(self, row: AgentConfig) -> AgentConfigResponse:
        primary_plain = decrypt_secret(row.primary_api_key_encrypted, self._seed)
        stt_plain = decrypt_secret(row.stt_api_key_encrypted, self._seed)
        tg_plain = decrypt_secret(row.telegram_bot_token_encrypted, self._seed)
        backups_out: list[BackupProviderItemResponse] = []
        for idx, entry in enumerate(sorted(row.backup_providers or [], key=lambda x: int(x.get("priority", 1)))):
            b_plain = decrypt_secret(entry.get("api_key_encrypted"), self._seed)
            backups_out.append(
                BackupProviderItemResponse(
                    id=str(entry.get("id") or f"backup-{idx + 1}"),
                    provider=entry["provider"],
                    model=entry["model"],
                    base_url=entry.get("base_url"),
                    api_key_masked=mask_api_key(b_plain),
                    has_api_key=bool(b_plain),
                    enabled=bool(entry.get("enabled", True)),
                    priority=int(entry.get("priority", idx + 1)),
                )
            )
        raw_integrations = row.tool_integrations or _default_integrations_copy()
        integrations_out = [ToolIntegrationItem.model_validate(item) for item in raw_integrations]
        return AgentConfigResponse(
            primary_provider=row.primary_provider,  # type: ignore[arg-type]
            primary_model=row.primary_model,
            primary_base_url=row.primary_base_url,
            primary_api_key_masked=mask_api_key(primary_plain),
            has_primary_api_key=bool(primary_plain),
            backup_providers=backups_out,
            stt_provider=row.stt_provider,  # type: ignore[arg-type]
            stt_model=row.stt_model,
            stt_api_key_masked=mask_api_key(stt_plain),
            has_stt_api_key=bool(stt_plain),
            embedding_provider=row.embedding_provider,  # type: ignore[arg-type]
            embedding_model=row.embedding_model,
            temperature=float(row.temperature),
            timeout_seconds=int(row.timeout_seconds),
            max_retries=int(row.max_retries),
            response_style=row.response_style,  # type: ignore[arg-type]
            language=row.language,  # type: ignore[arg-type]
            require_hitl_for_mutations=bool(row.require_hitl_for_mutations),
            auto_extract_brain_dump=bool(row.auto_extract_brain_dump),
            auto_generate_first_step=bool(row.auto_generate_first_step),
            overload_threshold=int(row.overload_threshold),
            stale_days_threshold=int(row.stale_days_threshold),
            morning_briefing_time=row.morning_briefing_time,
            evening_wrapup_time=row.evening_wrapup_time,
            monthly_budget_usd=float(row.monthly_budget_usd),
            custom_instructions=row.custom_instructions,
            telegram_enabled=bool(row.telegram_enabled),
            telegram_bot_token_masked=mask_api_key(tg_plain),
            has_telegram_bot_token=bool(tg_plain),
            telegram_chat_id=row.telegram_chat_id,
            tool_integrations=integrations_out,
            updated_at=row.updated_at,
        )

    async def get_config(self) -> AgentConfigResponse:
        row, _ = await self.get_or_seed_model()
        return self._to_response(row)

    def _resolve_updated_secret(
        self, existing_encrypted: str | None, incoming: str | None
    ) -> str | None:
        if incoming is None:
            return existing_encrypted
        cleaned = incoming.strip()
        if cleaned == "":
            return None
        return encrypt_secret(cleaned, self._seed)

    async def update_config(self, payload: AgentConfigUpdateRequest) -> AgentConfigResponse:
        row, _ = await self.get_or_seed_model()
        fields = payload.model_fields_set

        if "primary_provider" in fields and payload.primary_provider is not None:
            row.primary_provider = payload.primary_provider
        if "primary_model" in fields and payload.primary_model is not None:
            row.primary_model = payload.primary_model
        if "primary_base_url" in fields:
            row.primary_base_url = payload.primary_base_url
        if "primary_api_key" in fields:
            row.primary_api_key_encrypted = self._resolve_updated_secret(
                row.primary_api_key_encrypted, payload.primary_api_key
            )

        if "backup_providers" in fields and payload.backup_providers is not None:
            prev_by_id = {
                str(item.get("id")): item.get("api_key_encrypted")
                for item in (row.backup_providers or [])
                if item.get("id")
            }
            new_backups: list[dict[str, object]] = []
            for idx, item in enumerate(payload.backup_providers):
                bid = (item.id or "").strip() or str(uuid.uuid4())
                existing_enc = prev_by_id.get(bid)
                enc_key = self._resolve_updated_secret(existing_enc, item.api_key)
                new_backups.append(
                    {
                        "id": bid,
                        "provider": item.provider,
                        "model": item.model,
                        "base_url": item.base_url,
                        "api_key_encrypted": enc_key,
                        "enabled": item.enabled,
                        "priority": item.priority,
                    }
                )
            new_backups.sort(key=lambda x: int(x["priority"]))  # type: ignore[arg-type]
            row.backup_providers = new_backups

        if "stt_provider" in fields and payload.stt_provider is not None:
            row.stt_provider = payload.stt_provider
        if "stt_model" in fields and payload.stt_model is not None:
            row.stt_model = payload.stt_model
        if "stt_api_key" in fields:
            row.stt_api_key_encrypted = self._resolve_updated_secret(
                row.stt_api_key_encrypted, payload.stt_api_key
            )

        if "embedding_provider" in fields and payload.embedding_provider is not None:
            row.embedding_provider = payload.embedding_provider
        if "embedding_model" in fields and payload.embedding_model is not None:
            row.embedding_model = payload.embedding_model

        for attr in (
            "temperature",
            "timeout_seconds",
            "max_retries",
            "response_style",
            "language",
            "require_hitl_for_mutations",
            "auto_extract_brain_dump",
            "auto_generate_first_step",
            "overload_threshold",
            "stale_days_threshold",
            "morning_briefing_time",
            "evening_wrapup_time",
            "monthly_budget_usd",
            "custom_instructions",
        ):
            if attr in fields:
                val = getattr(payload, attr)
                if val is not None:
                    setattr(row, attr, val)

        if "telegram_enabled" in fields and payload.telegram_enabled is not None:
            row.telegram_enabled = payload.telegram_enabled
        if "telegram_bot_token" in fields:
            row.telegram_bot_token_encrypted = self._resolve_updated_secret(
                row.telegram_bot_token_encrypted, payload.telegram_bot_token
            )
        if "telegram_chat_id" in fields:
            cleaned_chat = (payload.telegram_chat_id or "").strip()
            row.telegram_chat_id = cleaned_chat or None
        if "tool_integrations" in fields and payload.tool_integrations is not None:
            row.tool_integrations = (
                [item.model_dump() for item in payload.tool_integrations]
                if payload.tool_integrations
                else _default_integrations_copy()
            )

        await self._session.commit()
        await self._session.refresh(row)

        tg_touched = any(
            k in fields for k in ("telegram_enabled", "telegram_bot_token", "telegram_chat_id")
        )
        if (
            tg_touched
            and _telegram_reload_hook is not None
            and self._user_id == self._settings.corbenix_default_user_id
        ):
            try:
                hook_res = _telegram_reload_hook()
                if inspect.isawaitable(hook_res):
                    await hook_res
            except Exception:
                logger.exception("Telegram hot-reload hook failed cleanly after agent-config update.")

        return self._to_response(row)

    async def get_telegram_runtime_credentials(self) -> tuple[bool, str, str]:
        """Resolve `(enabled, bot_token, chat_id)` from persisted DB row with `.env` fallback."""
        row = await repository.get_by_user(self._session, self._user_id)
        env_token = self._settings.telegram_bot_token.strip()
        env_chat = (
            self._settings.telegram_allowed_user_id.strip()
            or self._settings.telegram_allowed_chat_id.strip()
        )
        if row is None:
            return bool(env_token), env_token, env_chat

        db_token = (decrypt_secret(row.telegram_bot_token_encrypted, self._seed) or "").strip()
        db_chat = (row.telegram_chat_id or "").strip()
        return bool(row.telegram_enabled), (db_token or env_token), (db_chat or env_chat)

    async def get_thresholds(self) -> PlanningThresholds:
        row = await repository.get_by_user(self._session, self._user_id)
        if row is None:
            return PlanningThresholds()
        return PlanningThresholds(
            overload_threshold=int(row.overload_threshold),
            stale_days_threshold=int(row.stale_days_threshold),
        )

    async def get_monthly_budget(self) -> float:
        row = await repository.get_by_user(self._session, self._user_id)
        if row is None:
            return float(self._settings.monthly_budget_usd)
        return float(row.monthly_budget_usd)

    async def build_runtime_llm_config(self) -> RuntimeLLMConfig:
        """Assemble primary + ordered enabled backup failover chain from persisted config."""
        row = await repository.get_by_user(self._session, self._user_id)
        if row is None:
            p_prov = self._settings.llm_provider.strip().lower()
            backups: list[ProviderSpec] = []
            if p_prov not in ("stub", "openrouter") and self._settings.openrouter_api_key:
                backups.append(
                    ProviderSpec(
                        provider="openrouter",
                        model=self._settings.openrouter_model,
                        api_key=self._settings.openrouter_api_key,
                        enabled=True,
                        priority=1,
                    )
                )
            return RuntimeLLMConfig(
                primary=ProviderSpec(
                    provider=p_prov,
                    model=_default_model_for_provider(p_prov, self._settings),
                    api_key=_env_key_for_provider(p_prov, self._settings),
                ),
                backups=backups,
                embedding_provider=self._settings.embedding_provider.strip().lower(),
                embedding_model=self._settings.gemini_embedding_model,
                embedding_api_key=self._settings.gemini_api_key,
            )

        primary_key = decrypt_secret(row.primary_api_key_encrypted, self._seed) or _env_key_for_provider(
            row.primary_provider, self._settings
        )
        backup_specs: list[ProviderSpec] = []
        for idx, entry in enumerate(row.backup_providers or []):
            b_prov = str(entry["provider"])
            b_key = decrypt_secret(entry.get("api_key_encrypted"), self._seed) or _env_key_for_provider(
                b_prov, self._settings
            )
            backup_specs.append(
                ProviderSpec(
                    provider=b_prov,
                    model=str(entry["model"]),
                    api_key=b_key,
                    base_url=entry.get("base_url"),
                    enabled=bool(entry.get("enabled", True)),
                    priority=int(entry.get("priority", idx + 1)),
                )
            )
        emb_key = self._resolve_gemini_key_from_row(row)
        return RuntimeLLMConfig(
            primary=ProviderSpec(
                provider=row.primary_provider,
                model=row.primary_model,
                api_key=primary_key,
                base_url=row.primary_base_url,
            ),
            backups=sorted(backup_specs, key=lambda b: b.priority),
            embedding_provider=row.embedding_provider,
            embedding_model=row.embedding_model,
            embedding_api_key=emb_key,
            temperature=float(row.temperature),
            timeout_seconds=float(row.timeout_seconds),
            max_retries=int(row.max_retries),
            custom_instructions=row.custom_instructions or "",
        )

    def _resolve_gemini_key_from_row(self, row: AgentConfig | None) -> str:
        """Resolve Gemini key cleanly from primary Gemini -> backup Gemini -> `.env`."""
        if row is not None:
            if row.primary_provider == "gemini":
                pkey = (decrypt_secret(row.primary_api_key_encrypted, self._seed) or "").strip()
                if pkey:
                    return pkey
            ordered_backups = sorted(
                list(row.backup_providers or []),
                key=lambda b: (0 if bool(b.get("enabled", True)) else 1, int(b.get("priority", 99))),
            )
            for entry in ordered_backups:
                if str(entry.get("provider", "")).strip().lower() == "gemini":
                    bkey = (decrypt_secret(entry.get("api_key_encrypted"), self._seed) or "").strip()
                    if bkey:
                        return bkey
        return self._settings.gemini_api_key.strip()

    async def test_connection(
        self,
        payload: TestConnectionRequest,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> TestConnectionResponse:
        """Test a primary, backup, stt, or embedding provider connection without leaking secrets."""
        provider_name = payload.provider.strip().lower()
        model = payload.model.strip()

        if provider_name == "stub":
            stub_msg = (
                f"Chế độ Embedding ngoại tuyến (Stub) đã sẵn sàng ({EMBEDDING_DIMENSIONS} chiều)."
                if payload.slot == "embedding"
                else "Chế độ ngoại tuyến (Stub) đã sẵn sàng."
            )
            return TestConnectionResponse(
                ok=True,
                provider=provider_name,
                model=model,
                latency_ms=0,
                message=stub_msg,
            )

        if payload.slot == "embedding" and provider_name != "gemini":
            return TestConnectionResponse(
                ok=False,
                provider=provider_name,
                model=model,
                latency_ms=0,
                message="Chỉ hỗ trợ kiểm tra Embedding với nhà cung cấp gemini hoặc stub.",
            )

        # Resolve key: explicit request key -> saved slot key -> .env fallback
        resolved_key = (payload.api_key or "").strip()
        resolved_base_url = payload.base_url
        if not resolved_key:
            row = await repository.get_by_user(self._session, self._user_id)
            if payload.slot == "embedding":
                resolved_key = self._resolve_gemini_key_from_row(row)
            elif row is not None:
                if payload.slot == "stt":
                    resolved_key = decrypt_secret(row.stt_api_key_encrypted, self._seed) or ""
                elif payload.slot == "backup" and payload.backup_id:
                    for entry in row.backup_providers or []:
                        if str(entry.get("id")) == payload.backup_id:
                            resolved_key = decrypt_secret(entry.get("api_key_encrypted"), self._seed) or ""
                            resolved_base_url = resolved_base_url or entry.get("base_url")
                            break
                else:
                    resolved_key = decrypt_secret(row.primary_api_key_encrypted, self._seed) or ""
                    resolved_base_url = resolved_base_url or row.primary_base_url
        if not resolved_key:
            resolved_key = _env_key_for_provider(provider_name, self._settings)

        if not resolved_key:
            return TestConnectionResponse(
                ok=False,
                provider=provider_name,
                model=model,
                latency_ms=0,
                message="Chưa có khóa API cho nhà cung cấp này.",
            )

        if provider_name == "openai_compatible" and not resolved_base_url:
            return TestConnectionResponse(
                ok=False,
                provider=provider_name,
                model=model,
                latency_ms=0,
                message="Cần nhập Base URL cho nhà cung cấp tương thích OpenAI.",
            )

        started = time.perf_counter()
        try:
            if payload.slot == "embedding":
                emb_impl = GeminiProvider(
                    api_key=resolved_key,
                    model="unused",
                    embedding_model=model,
                    transport=transport,
                    timeout_seconds=10.0,
                )
                emb_res = await emb_impl.embed(["corbenix embedding check"])
                dims = len(emb_res.vectors[0]) if emb_res.vectors else 0
                if dims != EMBEDDING_DIMENSIONS:
                    raise ProviderError(
                        f"Embedding dimension mismatch: expected {EMBEDDING_DIMENSIONS}, got {dims}."
                    )
                latency = int((time.perf_counter() - started) * 1000)
                return TestConnectionResponse(
                    ok=True,
                    provider=provider_name,
                    model=model,
                    latency_ms=latency,
                    message=f"Kết nối Embedding {provider_name} ({model}) thành công ({dims} chiều).",
                )

            if payload.slot == "stt" and provider_name == "groq":
                async with httpx.AsyncClient(timeout=10.0, transport=transport) as client:
                    resp = await client.get(
                        f"https://api.groq.com/openai/v1/models/{model}",
                        headers={"Authorization": f"Bearer {resolved_key}"},
                    )
                    resp.raise_for_status()
                latency = int((time.perf_counter() - started) * 1000)
                return TestConnectionResponse(
                    ok=True,
                    provider=provider_name,
                    model=model,
                    latency_ms=latency,
                    message=f"Kết nối STT {provider_name} ({model}) thành công.",
                )

            provider_impl = build_provider_from_spec(
                ProviderSpec(
                    provider=provider_name,
                    model=model,
                    api_key=resolved_key,
                    base_url=resolved_base_url,
                ),
                timeout_seconds=10.0,
                temperature=0.0,
                transport=transport,
            )
            await provider_impl.complete(
                CompletionRequest(
                    prompt_name="connection_ping",
                    system="JSON",
                    user="ping",
                    variables={},
                    json_mode=True,
                )
            )
        except (ProviderConfigError, ProviderError, httpx.HTTPError) as exc:
            latency = int((time.perf_counter() - started) * 1000)
            safe_err = _redact_secret(str(exc), resolved_key)
            return TestConnectionResponse(
                ok=False,
                provider=provider_name,
                model=model,
                latency_ms=latency,
                message=f"Kết nối thất bại ({type(exc).__name__}): {safe_err}",
            )

        latency = int((time.perf_counter() - started) * 1000)
        return TestConnectionResponse(
            ok=True,
            provider=provider_name,
            model=model,
            latency_ms=latency,
            message=f"Kết nối {provider_name} ({model}) thành công trong {latency} ms.",
        )

    async def run_sandbox_test(
        self,
        payload: SandboxTestRequest,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> SandboxTestResponse:
        """Execute a quick 1-turn sandbox test against the active saved AgentConfig + failover."""
        cfg_row, _ = await self.get_or_seed_model()
        runtime_cfg = await self.build_runtime_llm_config()
        telemetry = TelemetryService(
            self._session,
            user_id=self._user_id,
            timezone=self._settings.timezone,
            budget_usd=float(cfg_row.monthly_budget_usd),
        )

        class _SandboxOutput(BaseModel):
            reply_text: str = Field(min_length=1, max_length=2000)

        started = time.perf_counter()
        try:
            router = LLMRouter.from_runtime_config(
                runtime_cfg, recorder=telemetry, transport=transport
            )
            if isinstance(router.llm, StubProvider) or hasattr(router.llm, "register_rule"):
                style = cfg_row.response_style
                lang = cfg_row.language

                def _stub_sandbox_rule(vars_dict: dict[str, object]) -> str:
                    p_txt = " ".join(str(vars_dict.get("prompt", "")).split())
                    if lang == "en":
                        reply = (
                            f"[Offline Stub | style={style}] Received test prompt: \"{p_txt}\". "
                            "Corbenix routing and telemetry are ready."
                        )
                    else:
                        reply = (
                            f"[Chế độ ngoại tuyến | phong cách={style}] Đã tiếp nhận câu thử: \"{p_txt}\". "
                            "Luồng định tuyến trợ lý và ghi vết thống kê đang hoạt động bình thường."
                        )
                    return json.dumps({"reply_text": reply}, ensure_ascii=False)

                router.llm.register_rule("sandbox_test", _stub_sandbox_rule)

            trace = TraceContext(graph_name="sandbox", node_name="sandbox_test")
            out = await router.complete_structured(
                "sandbox_test",
                {"prompt": payload.prompt},
                _SandboxOutput,
                trace=trace,
                recorder=telemetry,
            )
            await self._session.commit()
            spans = await telemetry.recent_traces(limit=10, trace_id=trace.trace_id)
            ok_span = next((s for s in spans if s.status == "ok"), spans[0] if spans else None)
            used_provider = (
                (ok_span.trace_metadata or {}).get("provider")
                if ok_span is not None
                else runtime_cfg.primary.provider
            ) or runtime_cfg.primary.provider
            used_model = (
                (ok_span.trace_metadata or {}).get("model")
                if ok_span is not None
                else runtime_cfg.primary.model
            ) or runtime_cfg.primary.model
            latency = int((time.perf_counter() - started) * 1000)
            return SandboxTestResponse(
                ok=True,
                provider=str(used_provider),
                model=str(used_model),
                latency_ms=latency,
                reply_text=out.reply_text,
            )
        except (LLMRouterError, ProviderConfigError, Exception) as exc:
            await self._session.commit()
            latency = int((time.perf_counter() - started) * 1000)
            return SandboxTestResponse(
                ok=False,
                provider=runtime_cfg.primary.provider,
                model=runtime_cfg.primary.model,
                latency_ms=latency,
                reply_text=f"Không thể hoàn tất thử nghiệm ({type(exc).__name__}): {exc}",
            )

    async def test_telegram(
        self,
        payload: TelegramTestRequest,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> TelegramTestResponse:
        """Verify Telegram Bot token via `getMe`; never leaks raw bot token in errors."""
        resolved_token = (payload.bot_token or "").strip()
        if not resolved_token:
            row = await repository.get_by_user(self._session, self._user_id)
            if row is not None:
                resolved_token = decrypt_secret(row.telegram_bot_token_encrypted, self._seed) or ""
        if not resolved_token:
            resolved_token = self._settings.telegram_bot_token.strip()

        if not resolved_token:
            return TelegramTestResponse(
                ok=False,
                bot_username=None,
                latency_ms=0,
                message="Chưa có Telegram Bot Token để kiểm tra.",
            )

        started = time.perf_counter()
        url = f"https://api.telegram.org/bot{resolved_token}/getMe"
        try:
            async with httpx.AsyncClient(timeout=8.0, transport=transport) as client:
                resp = await client.get(url)
            latency = int((time.perf_counter() - started) * 1000)
            try:
                body = resp.json()
            except ValueError:
                body = {}

            if resp.status_code >= 400:
                desc = _redact_secret(str(body.get("description") or ""), resolved_token).strip()
                detail = f": {desc}" if desc else ""
                return TelegramTestResponse(
                    ok=False,
                    bot_username=None,
                    latency_ms=latency,
                    message=f"Telegram API từ chối kết nối (HTTP {resp.status_code}){detail}.",
                )

            if isinstance(body, dict) and body.get("ok") is True and isinstance(body.get("result"), dict):
                username = str(body["result"].get("username") or "").lstrip("@").strip() or None
                handle_label = f"@{username}" if username else "Telegram Bot"
                return TelegramTestResponse(
                    ok=True,
                    bot_username=username,
                    latency_ms=latency,
                    message=f"Kết nối {handle_label} thành công trong {latency} ms.",
                )

            raw_desc = (
                str(body.get("description") or "Phản hồi Telegram không hợp lệ.")
                if isinstance(body, dict)
                else "Phản hồi Telegram không hợp lệ."
            )
            safe_desc = _redact_secret(raw_desc, resolved_token)
            return TelegramTestResponse(
                ok=False,
                bot_username=None,
                latency_ms=latency,
                message=f"Telegram không xác nhận bot: {safe_desc}",
            )
        except httpx.TimeoutException:
            latency = int((time.perf_counter() - started) * 1000)
            return TelegramTestResponse(
                ok=False,
                bot_username=None,
                latency_ms=latency,
                message="Hết thời gian chờ kết nối Telegram API (8s).",
            )
        except httpx.HTTPError as exc:
            latency = int((time.perf_counter() - started) * 1000)
            return TelegramTestResponse(
                ok=False,
                bot_username=None,
                latency_ms=latency,
                message=f"Không thể kết nối Telegram API ({type(exc).__name__}).",
            )
