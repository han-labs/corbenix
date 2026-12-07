"""Provider-agnostic LLM/embedding router (Stub, Gemini, Groq, OpenRouter).

Prompts come exclusively from the versioned YAML registry. Every call is timed and
reported to an injected `TelemetryRecorder` (trace span + token usage + estimated cost).
"""

from collections.abc import Callable
from dataclasses import dataclass, field
import hashlib
import json
import logging
import math
import re
import time
from typing import Any, Protocol, TypeVar
import unicodedata

import httpx
from pydantic import BaseModel, ValidationError

from app.config import Settings, get_settings
from app.core.cache import (
    EMBEDDING_CACHE,
    TtlLruCache,
    clear_embedding_cache,
    get_embedding_cache_stats,
)
from app.core.telemetry import (
    LLMCallRecord,
    PricingTable,
    TelemetryRecorder,
    TraceContext,
    new_span_id,
)
from app.prompts.loader import PromptRegistry

logger = logging.getLogger(__name__)

EMBEDDING_DIMENSIONS = 768
HTTP_TIMEOUT_SECONDS = 20.0
SchemaT = TypeVar("SchemaT", bound=BaseModel)


class LLMRouterError(RuntimeError):
    """Base error for router failures."""


class ProviderConfigError(LLMRouterError):
    """Unknown provider or missing API key."""


class ProviderError(LLMRouterError):
    """Upstream provider call failed."""


class LLMOutputError(LLMRouterError):
    """Provider output was not valid JSON for the requested schema."""


class EmbeddingDimensionError(ValueError):
    """Embedding vector does not have the required dimensionality."""


def assert_embedding_dims(vector: list[float], expected: int = EMBEDDING_DIMENSIONS) -> list[float]:
    """Runtime guard used before any embedding is used or written to the DB."""
    if len(vector) != expected:
        raise EmbeddingDimensionError(
            f"Embedding must be {expected}-d, got {len(vector)}-d."
        )
    if not all(math.isfinite(v) for v in vector):
        raise EmbeddingDimensionError("Embedding contains non-finite values.")
    return vector


def normalize_text(text: str) -> str:
    """Lowercase, strip Vietnamese diacritics (including d-stroke)."""
    decomposed = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def _normalize_embed_cache_text(text: str) -> str:
    """Normalize Unicode NFC and whitespace while preserving semantic diacritics."""
    return " ".join(unicodedata.normalize("NFC", text or "").strip().split())


@dataclass(frozen=True)
class CompletionRequest:
    prompt_name: str
    system: str
    user: str
    variables: dict[str, Any]
    json_mode: bool = True


@dataclass(frozen=True)
class CompletionResult:
    text: str
    tokens_in: int
    tokens_out: int
    provider: str
    model: str


@dataclass(frozen=True)
class EmbeddingResult:
    vectors: list[list[float]]
    tokens_in: int
    provider: str
    model: str


class LLMProvider(Protocol):
    name: str
    model: str

    async def complete(self, request: CompletionRequest) -> CompletionResult: ...


class EmbeddingProvider(Protocol):
    name: str
    model: str

    async def embed(self, texts: list[str]) -> EmbeddingResult: ...


def _approx_tokens(text: str) -> int:
    return max(1, len(text) // 4)


# --------------------------------------------------------------------------- Stub


_FIRST_STEP_RULES: tuple[tuple[tuple[str, ...], str, int], ...] = (
    (("gui", "nhan tin", "tra loi", "lien he", "goi", "hen", "email", "mail", "nhac"),
     "Mở ứng dụng liên lạc và soạn nháp 1-2 dòng đầu tiên cho: {title}", 3),
    (("viet", "soan", "bao cao", "slide", "tai lieu", "lam bai"),
     "Mở file trống và viết 3 gạch đầu dòng dàn ý cho: {title}", 5),
    (("hoc", "doc", "on ", "xem", "nghien cuu", "tim hieu"),
     "Mở tài liệu và đọc lướt mục lục, ghi 1 câu hỏi cần trả lời cho: {title}", 5),
    (("mua", "dat ", "thanh toan", "nop", "dang ky"),
     "Mở trang/ứng dụng liên quan và chuẩn bị sẵn thông tin cần điền cho: {title}", 4),
    (("sua", "fix", "debug", "deploy", "cai dat", "code", "cau hinh"),
     "Mở dự án, chạy lại lỗi/lệnh liên quan và ghi lại kết quả đầu tiên cho: {title}", 5),
)
_FIRST_STEP_DEFAULT = ("Mở đầu việc và viết ra 1 dòng: kết quả cuối cùng cần đạt cho: {title}", 2)
_MAX_TITLE_CHARS = 60

StubRule = Callable[[dict[str, Any]], str]


class StubProvider:
    """Offline deterministic provider: rule-based completions and hashed 768-d embeddings.

    Rules are heuristics over the task text (no dataset lookup). Other modules may add
    rules for their prompts via `register_rule`.
    """

    name = "stub"
    model = "stub-rules-v1"
    embedding_model = "stub-hash-768"
    similarity_floor = 0.25  # lexical hash vectors: related >= ~0.28, unrelated <= ~0.07

    def __init__(self, dimensions: int = EMBEDDING_DIMENSIONS):
        self._dimensions = dimensions
        self._rules: dict[str, StubRule] = {"first_step": self._first_step_rule}

    def register_rule(self, prompt_name: str, rule: StubRule) -> None:
        self._rules[prompt_name] = rule

    @staticmethod
    def _first_step_rule(variables: dict[str, Any]) -> str:
        title = " ".join(str(variables.get("title", "")).split())
        folded = f"{normalize_text(title)} "
        action_tpl, minutes = _FIRST_STEP_DEFAULT
        for keywords, template, mins in _FIRST_STEP_RULES:
            if any(folded.startswith(k.strip() + " ") for k in keywords):
                action_tpl, minutes = template, mins
                break
        short = title if len(title) <= _MAX_TITLE_CHARS else title[: _MAX_TITLE_CHARS - 1] + "…"
        return json.dumps({"action": action_tpl.format(title=short or "đầu việc này"),
                           "minutes": minutes}, ensure_ascii=False)

    async def complete(self, request: CompletionRequest) -> CompletionResult:
        rule = self._rules.get(request.prompt_name)
        if rule is None:
            raise ProviderError(f"StubProvider has no rule for prompt '{request.prompt_name}'.")
        text = rule(request.variables)
        return CompletionResult(
            text=text,
            tokens_in=_approx_tokens(request.system + request.user),
            tokens_out=_approx_tokens(text),
            provider=self.name,
            model=self.model,
        )

    def _embed_one(self, text: str) -> list[float]:
        tokens = re.findall(r"[a-z0-9]+", normalize_text(text))
        vec = [0.0] * self._dimensions

        def add(feature: str, weight: float) -> None:
            digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
            value = int.from_bytes(digest, "big")
            sign = 1.0 if (value >> 63) & 1 else -1.0
            vec[value % self._dimensions] += sign * weight

        for token in tokens:
            add(f"w:{token}", 1.0)
            padded = f"^{token}$"
            for i in range(len(padded) - 2):
                add(f"t:{padded[i:i + 3]}", 0.5)
        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0.0:
            vec[0] = 1.0  # avoid zero vectors (undefined cosine)
            return vec
        return [v / norm for v in vec]

    async def embed(self, texts: list[str]) -> EmbeddingResult:
        return EmbeddingResult(
            vectors=[self._embed_one(t) for t in texts],
            tokens_in=sum(_approx_tokens(t) for t in texts),
            provider=self.name,
            model=self.embedding_model,
        )


# ----------------------------------------------------------------- HTTP providers


async def _post_json(
    client_factory: Callable[[], httpx.AsyncClient],
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
    provider: str,
) -> dict[str, Any]:
    try:
        async with client_factory() as client:
            response = await client.post(url, headers=headers, json=payload)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPStatusError as exc:
        raise ProviderError(f"{provider} HTTP {exc.response.status_code}") from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise ProviderError(f"{provider} request failed: {type(exc).__name__}") from exc


class _HttpProvider:
    def __init__(
        self,
        api_key: str,
        model: str,
        transport: httpx.AsyncBaseTransport | None = None,
        *,
        timeout_seconds: float = HTTP_TIMEOUT_SECONDS,
        temperature: float = 0.2,
    ):
        if not api_key:
            raise ProviderConfigError(f"API key for provider '{self.name}' is not configured.")
        self._api_key = api_key
        self.model = model
        self._transport = transport
        self._timeout = timeout_seconds
        self._temperature = temperature

    name = "http"

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=self._timeout, transport=self._transport)


class GeminiProvider(_HttpProvider):
    name = "gemini"
    _base = "https://generativelanguage.googleapis.com/v1beta/models"
    # Uncalibrated starting point for Gemini embeddings (needs live calibration, see T-002 report).
    similarity_floor = 0.5

    def __init__(
        self,
        api_key: str,
        model: str,
        embedding_model: str = "text-embedding-004",
        transport: httpx.AsyncBaseTransport | None = None,
        *,
        timeout_seconds: float = HTTP_TIMEOUT_SECONDS,
        temperature: float = 0.2,
    ):
        super().__init__(
            api_key,
            model,
            transport,
            timeout_seconds=timeout_seconds,
            temperature=temperature,
        )
        self.embedding_model = embedding_model

    async def complete(self, request: CompletionRequest) -> CompletionResult:
        gen_cfg: dict[str, Any] = {"temperature": self._temperature}
        if request.json_mode:
            gen_cfg["responseMimeType"] = "application/json"
        payload: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": request.system}]},
            "contents": [{"role": "user", "parts": [{"text": request.user}]}],
            "generationConfig": gen_cfg,
        }
        data = await _post_json(
            self._client, f"{self._base}/{self.model}:generateContent",
            {"x-goog-api-key": self._api_key}, payload, self.name,
        )
        try:
            text = data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError) as exc:
            raise ProviderError("gemini returned no candidate text") from exc
        usage = data.get("usageMetadata") or {}
        return CompletionResult(text, int(usage.get("promptTokenCount", 0)),
                                int(usage.get("candidatesTokenCount", 0)), self.name, self.model)

    async def embed(self, texts: list[str]) -> EmbeddingResult:
        vectors: list[list[float]] = []
        for text in texts:
            data = await _post_json(
                self._client, f"{self._base}/{self.embedding_model}:embedContent",
                {"x-goog-api-key": self._api_key},
                {"model": f"models/{self.embedding_model}",
                 "content": {"parts": [{"text": text}]},
                 "outputDimensionality": EMBEDDING_DIMENSIONS},
                self.name,
            )
            try:
                vectors.append([float(v) for v in data["embedding"]["values"]])
            except (KeyError, TypeError) as exc:
                raise ProviderError("gemini returned no embedding values") from exc
        return EmbeddingResult(vectors, sum(_approx_tokens(t) for t in texts),
                               self.name, self.embedding_model)


class _OpenAICompatProvider(_HttpProvider):
    _url = ""

    async def complete(self, request: CompletionRequest) -> CompletionResult:
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": [{"role": "system", "content": request.system},
                         {"role": "user", "content": request.user}],
            "temperature": self._temperature,
        }
        if request.json_mode:
            payload["response_format"] = {"type": "json_object"}
        data = await _post_json(
            self._client, self._url, {"Authorization": f"Bearer {self._api_key}"},
            payload, self.name,
        )
        try:
            text = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise ProviderError(f"{self.name} returned no message content") from exc
        usage = data.get("usage") or {}
        return CompletionResult(text, int(usage.get("prompt_tokens", 0)),
                                int(usage.get("completion_tokens", 0)), self.name, self.model)


class GroqProvider(_OpenAICompatProvider):
    name = "groq"
    _url = "https://api.groq.com/openai/v1/chat/completions"


class OpenRouterProvider(_OpenAICompatProvider):
    name = "openrouter"
    _url = "https://openrouter.ai/api/v1/chat/completions"


class OpenAICompatibleProvider(_OpenAICompatProvider):
    name = "openai_compatible"

    def __init__(
        self,
        api_key: str,
        model: str,
        base_url: str,
        transport: httpx.AsyncBaseTransport | None = None,
        *,
        timeout_seconds: float = HTTP_TIMEOUT_SECONDS,
        temperature: float = 0.2,
    ):
        cleaned = (base_url or "").strip().rstrip("/")
        if not cleaned.startswith(("http://", "https://")):
            raise ProviderConfigError("openai_compatible requires an http:// or https:// base_url.")
        super().__init__(
            api_key,
            model,
            transport,
            timeout_seconds=timeout_seconds,
            temperature=temperature,
        )
        self._url = cleaned if cleaned.endswith("/chat/completions") else f"{cleaned}/chat/completions"


# ------------------------------------------------------------------------ Router


@dataclass(frozen=True)
class ProviderSpec:
    """Provider selection entry for primary or backup failover chain."""

    provider: str
    model: str
    api_key: str = ""
    base_url: str | None = None
    enabled: bool = True
    priority: int = 1


@dataclass(frozen=True)
class RuntimeLLMConfig:
    """Resolved per-user LLM routing configuration (primary + ordered backups)."""

    primary: ProviderSpec
    backups: list[ProviderSpec] = field(default_factory=list)
    embedding_provider: str = "stub"
    embedding_model: str = "text-embedding-004"
    embedding_api_key: str = ""
    temperature: float = 0.2
    timeout_seconds: float = HTTP_TIMEOUT_SECONDS
    max_retries: int = 1
    custom_instructions: str = ""


def build_provider_from_spec(
    spec: ProviderSpec,
    *,
    temperature: float = 0.2,
    timeout_seconds: float = HTTP_TIMEOUT_SECONDS,
    transport: httpx.AsyncBaseTransport | None = None,
) -> LLMProvider:
    which = spec.provider.strip().lower()
    if which == "stub":
        return StubProvider()
    if which == "gemini":
        return GeminiProvider(
            spec.api_key,
            spec.model,
            transport=transport,
            timeout_seconds=timeout_seconds,
            temperature=temperature,
        )
    if which == "groq":
        return GroqProvider(
            spec.api_key,
            spec.model,
            transport=transport,
            timeout_seconds=timeout_seconds,
            temperature=temperature,
        )
    if which == "openrouter":
        return OpenRouterProvider(
            spec.api_key,
            spec.model,
            transport=transport,
            timeout_seconds=timeout_seconds,
            temperature=temperature,
        )
    if which == "openai_compatible":
        return OpenAICompatibleProvider(
            spec.api_key,
            spec.model,
            spec.base_url or "",
            transport=transport,
            timeout_seconds=timeout_seconds,
            temperature=temperature,
        )
    raise ProviderConfigError(f"Unknown LLM provider '{which}'.")


def _build_llm(settings: Settings, which: str,
               transport: httpx.AsyncBaseTransport | None) -> LLMProvider:
    if which == "stub":
        return StubProvider()
    if which == "gemini":
        return GeminiProvider(settings.gemini_api_key, settings.gemini_model,
                              settings.gemini_embedding_model, transport)
    if which == "groq":
        return GroqProvider(settings.groq_api_key, settings.groq_model, transport)
    if which == "openrouter":
        return OpenRouterProvider(settings.openrouter_api_key, settings.openrouter_model, transport)
    raise ProviderConfigError(f"Unknown LLM provider '{which}'.")


def _build_embedder(settings: Settings, which: str,
                    transport: httpx.AsyncBaseTransport | None) -> EmbeddingProvider:
    if which == "stub":
        return StubProvider(settings.embedding_dimensions)
    if which == "gemini":
        return GeminiProvider(settings.gemini_api_key, settings.gemini_model,
                              settings.gemini_embedding_model, transport)
    raise ProviderConfigError(f"Embedding provider '{which}' is not supported (use stub|gemini).")


@dataclass
class LLMRouter:
    llm: LLMProvider
    embedder: EmbeddingProvider
    registry: PromptRegistry
    pricing: PricingTable
    recorder: TelemetryRecorder | None = None
    fallback: LLMProvider | None = None
    backups: list[LLMProvider] = field(default_factory=list)
    max_retries: int = 0
    custom_instructions: str = ""
    embedding_dims: int = EMBEDDING_DIMENSIONS
    embedding_cache: TtlLruCache[tuple[str, str, str], tuple[float, ...]] | None = field(
        default_factory=lambda: EMBEDDING_CACHE,
        repr=False,
    )
    _clock: Callable[[], float] = field(default=time.perf_counter, repr=False)

    @classmethod
    def from_settings(
        cls,
        settings: Settings | None = None,
        *,
        registry: PromptRegistry | None = None,
        pricing: PricingTable | None = None,
        recorder: TelemetryRecorder | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> "LLMRouter":
        settings = settings or get_settings()
        primary = settings.llm_provider.strip().lower()
        fallback: LLMProvider | None = None
        if primary != "openrouter" and primary != "stub" and settings.openrouter_api_key:
            fallback = _build_llm(settings, "openrouter", transport)
        if settings.embedding_dimensions != EMBEDDING_DIMENSIONS:
            raise ProviderConfigError("EMBEDDING_DIMENSIONS must be 768 (DB vector(768)).")
        return cls(
            llm=_build_llm(settings, primary, transport),
            embedder=_build_embedder(settings, settings.embedding_provider.strip().lower(), transport),
            registry=registry or PromptRegistry(),
            pricing=pricing or PricingTable.load(),
            recorder=recorder,
            fallback=fallback,
        )

    @classmethod
    def from_runtime_config(
        cls,
        config: RuntimeLLMConfig,
        *,
        registry: PromptRegistry | None = None,
        pricing: PricingTable | None = None,
        recorder: TelemetryRecorder | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> "LLMRouter":
        """Build router with primary + ordered enabled backup failover chain."""
        primary_provider = build_provider_from_spec(
            config.primary,
            temperature=config.temperature,
            timeout_seconds=config.timeout_seconds,
            transport=transport,
        )
        ordered_specs = sorted(
            (b for b in config.backups if b.enabled),
            key=lambda b: b.priority,
        )
        backup_providers = [
            build_provider_from_spec(
                spec,
                temperature=config.temperature,
                timeout_seconds=config.timeout_seconds,
                transport=transport,
            )
            for spec in ordered_specs
        ]
        emb_which = config.embedding_provider.strip().lower()
        if emb_which == "gemini":
            embedder: EmbeddingProvider = GeminiProvider(
                config.embedding_api_key,
                config.primary.model,
                config.embedding_model,
                transport=transport,
                timeout_seconds=config.timeout_seconds,
                temperature=config.temperature,
            )
        elif emb_which == "stub":
            embedder = StubProvider(EMBEDDING_DIMENSIONS)
        else:
            raise ProviderConfigError(f"Embedding provider '{emb_which}' is not supported.")

        return cls(
            llm=primary_provider,
            embedder=embedder,
            registry=registry or PromptRegistry(),
            pricing=pricing or PricingTable.load(),
            recorder=recorder,
            backups=backup_providers,
            max_retries=max(0, config.max_retries),
            custom_instructions=config.custom_instructions.strip(),
        )

    async def _record(self, recorder: TelemetryRecorder | None, record: LLMCallRecord) -> None:
        target = recorder or self.recorder
        if target is None:
            return
        try:
            await target.record_llm_call(record)
        except Exception:  # telemetry must never break the main flow
            logger.exception("Failed to persist telemetry for trace %s", record.trace_id)

    async def complete_structured(
        self,
        prompt_name: str,
        variables: dict[str, Any],
        schema: type[SchemaT],
        *,
        trace: TraceContext | None = None,
        recorder: TelemetryRecorder | None = None,
    ) -> SchemaT:
        """Render a registry prompt, try primary then ordered backup providers, validate JSON."""
        template = self.registry.get(prompt_name)
        system, user = template.render(**variables)
        if self.custom_instructions:
            system = (
                f"{system}\n\n"
                f"<user_preferences>{self.custom_instructions}</user_preferences>"
            )
        request = CompletionRequest(prompt_name, system, user, dict(variables))
        trace = trace or TraceContext(node_name=prompt_name)
        providers = [self.llm] + list(self.backups) + ([self.fallback] if self.fallback else [])
        attempts_per_provider = 1 + max(0, self.max_retries)
        last_error: Exception | None = None

        for idx, provider in enumerate(providers):
            for attempt in range(attempts_per_provider):
                started = self._clock()
                try:
                    result = await provider.complete(request)
                    latency = int((self._clock() - started) * 1000)
                    parsed = self._parse(result.text, schema)
                except (ProviderError, LLMOutputError) as exc:
                    last_error = exc
                    latency = int((self._clock() - started) * 1000)
                    await self._record(recorder, LLMCallRecord(
                        trace.trace_id, new_span_id(), trace.parent_span_id, trace.graph_name,
                        trace.node_name, provider.name, provider.model, latency, 0, 0,
                        self.pricing.estimate(provider.name, provider.model, 0, 0), "error",
                        template.name, template.version, template.sha256,
                        {**trace.metadata, "error": type(exc).__name__, "attempt": attempt + 1,
                         "failover_tier": idx},
                    ))
                    continue
                await self._record(recorder, LLMCallRecord(
                    trace.trace_id, new_span_id(), trace.parent_span_id, trace.graph_name,
                    trace.node_name, result.provider, result.model, latency, result.tokens_in,
                    result.tokens_out,
                    self.pricing.estimate(result.provider, result.model, result.tokens_in,
                                          result.tokens_out),
                    "ok", template.name, template.version, template.sha256,
                    {**trace.metadata, "failover_tier": idx},
                ))
                return parsed
        assert last_error is not None
        raise last_error

    @staticmethod
    def _parse(text: str, schema: type[SchemaT]) -> SchemaT:
        cleaned = text.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", cleaned)
        try:
            return schema.model_validate(json.loads(cleaned))
        except (json.JSONDecodeError, ValidationError) as exc:
            raise LLMOutputError(f"Output did not match {schema.__name__}: {type(exc).__name__}") from exc

    async def embed(
        self,
        texts: list[str],
        *,
        trace: TraceContext | None = None,
        recorder: TelemetryRecorder | None = None,
    ) -> list[list[float]]:
        """Embed texts with in-process LRU TTL caching and 768-d validation."""
        if not texts:
            return []

        trace = trace or TraceContext(node_name="embed")
        provider_name = self.embedder.name
        emb_model = getattr(self.embedder, "embedding_model", self.embedder.model)
        cache = self.embedding_cache

        results: list[list[float] | None] = [None] * len(texts)
        miss_groups: dict[tuple[str, str, str], tuple[str, list[int]]] = {}

        for idx, raw_text in enumerate(texts):
            key = (provider_name, emb_model, _normalize_embed_cache_text(raw_text))
            cached = cache.get(key) if cache is not None else None
            if cached is not None:
                results[idx] = list(cached)
            elif key in miss_groups:
                miss_groups[key][1].append(idx)
            else:
                miss_groups[key] = (raw_text, [idx])

        if not miss_groups:
            return [vec for vec in results if vec is not None]

        miss_entries = list(miss_groups.items())
        miss_texts = [raw_text for _key, (raw_text, _indices) in miss_entries]

        started = self._clock()
        try:
            result = await self.embedder.embed(miss_texts)
            for vector in result.vectors:
                assert_embedding_dims(vector, self.embedding_dims)
            if len(result.vectors) != len(miss_texts):
                raise ProviderError("Embedding count does not match input count.")
        except (ProviderError, EmbeddingDimensionError) as exc:
            await self._record(recorder, LLMCallRecord(
                trace.trace_id, new_span_id(), trace.parent_span_id, trace.graph_name,
                trace.node_name, self.embedder.name, emb_model,
                int((self._clock() - started) * 1000), 0, 0,
                self.pricing.estimate(self.embedder.name, emb_model, 0, 0), "error",
                metadata={**trace.metadata, "error": type(exc).__name__},
            ))
            raise

        for (cache_key, (_raw_text, indices)), vector in zip(miss_entries, result.vectors, strict=True):
            if cache is not None:
                cache.set(cache_key, tuple(vector))
            for idx in indices:
                results[idx] = list(vector)

        await self._record(recorder, LLMCallRecord(
            trace.trace_id, new_span_id(), trace.parent_span_id, trace.graph_name,
            trace.node_name, result.provider, result.model,
            int((self._clock() - started) * 1000), result.tokens_in, 0,
            self.pricing.estimate(result.provider, result.model, result.tokens_in, 0),
            "ok", metadata=dict(trace.metadata),
        ))
        return [vec for vec in results if vec is not None]


__all__ = [
    "EMBEDDING_DIMENSIONS", "EmbeddingDimensionError", "GeminiProvider",
    "GroqProvider", "LLMOutputError", "LLMRouter", "LLMRouterError",
    "OpenAICompatibleProvider", "OpenRouterProvider", "ProviderConfigError",
    "ProviderError", "ProviderSpec", "RuntimeLLMConfig", "StubProvider",
    "assert_embedding_dims", "build_provider_from_spec",
    "clear_embedding_cache", "get_embedding_cache_stats", "normalize_text",
]
