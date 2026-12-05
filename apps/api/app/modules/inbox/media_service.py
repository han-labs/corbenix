"""Multimodal media validation, path-safe storage, STT/vision adapters, and 7-day audio purge."""

import base64
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
import logging
import mimetypes
from pathlib import Path
import uuid

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.telemetry import LLMCallRecord, PricingTable, TelemetryRecorder, TraceContext, new_span_id
from app.modules.inbox import repository
from app.prompts.loader import PromptRegistry

logger = logging.getLogger(__name__)

IMAGE_MIME_EXTENSIONS: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
AUDIO_MIME_EXTENSIONS: dict[str, str] = {
    "audio/ogg": ".ogg",
    "audio/opus": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/webm": ".webm",
}

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_AUDIO_BYTES = 25 * 1024 * 1024
HTTP_TIMEOUT_SECONDS = 25.0
WHISPER_IT_HINT_PROMPT = "FastAPI, pgvector, PostgreSQL, Docker, PR, deploy, Corbenix, HNSW, RRF"


class MediaValidationError(ValueError):
    """Unsupported media type, empty file, or oversized payload."""


class MediaSecurityError(PermissionError):
    """Path traversal or unsafe media reference detected."""


class MediaProcessingError(RuntimeError):
    """Upstream STT or multimodal vision request failed."""


@dataclass(frozen=True)
class StoredMedia:
    relative_path: str
    media_kind: str
    mime_type: str
    byte_size: int


def _normalize_mime(mime_type: str | None, filename: str | None) -> str:
    if mime_type:
        cleaned = mime_type.split(";", 1)[0].strip().lower()
        if cleaned and cleaned != "application/octet-stream":
            return cleaned
    if filename:
        guessed, _ = mimetypes.guess_type(filename)
        if guessed:
            return guessed.lower()
    return ""


def validate_and_store_media(
    *,
    media_root: str | Path,
    content: bytes,
    mime_type: str | None,
    filename: str | None = None,
    expected_kind: str | None = None,
) -> StoredMedia:
    """Validate MIME + size and store under a UUID filename inside `media_root`."""
    if not content:
        raise MediaValidationError("Tệp đính kèm rỗng.")

    norm_mime = _normalize_mime(mime_type, filename)
    if norm_mime in IMAGE_MIME_EXTENSIONS:
        kind, ext, max_bytes = "image", IMAGE_MIME_EXTENSIONS[norm_mime], MAX_IMAGE_BYTES
    elif norm_mime in AUDIO_MIME_EXTENSIONS:
        kind, ext, max_bytes = "audio", AUDIO_MIME_EXTENSIONS[norm_mime], MAX_AUDIO_BYTES
    else:
        raise MediaValidationError(f"Định dạng tệp không được hỗ trợ: {norm_mime or 'unknown'}.")

    if expected_kind and expected_kind != kind:
        raise MediaValidationError(
            f"Loại tệp không khớp: mong đợi {expected_kind}, nhận {kind}."
        )
    if len(content) > max_bytes:
        raise MediaValidationError(
            f"Tệp quá lớn ({len(content)} bytes), vượt giới hạn {max_bytes} bytes."
        )

    root = Path(media_root).resolve()
    subdir = root / ("images" if kind == "image" else "audio")
    subdir.mkdir(parents=True, exist_ok=True)
    target = (subdir / f"{uuid.uuid4().hex}{ext}").resolve()
    if not target.is_relative_to(root):
        raise MediaSecurityError("Đường dẫn lưu tệp không hợp lệ.")
    target.write_bytes(content)

    rel_path = target.relative_to(root).as_posix()
    return StoredMedia(rel_path, kind, norm_mime, len(content))


def resolve_safe_media_path(media_root: str | Path, relative_path: str) -> Path:
    """Strictly validate `relative_path` against `media_root`, blocking all traversal."""
    if not relative_path or "\x00" in relative_path:
        raise MediaSecurityError("Đường dẫn tệp không hợp lệ.")
    cleaned = relative_path.replace("\\", "/").strip()
    if cleaned.startswith("/") or ":" in cleaned.split("/", 1)[0]:
        raise MediaSecurityError("Đường dẫn tuyệt đối bị từ chối.")
    parts = [p for p in cleaned.split("/") if p]
    if any(part in ("..", ".") for part in parts):
        raise MediaSecurityError("Phát hiện truy cập ngoài thư mục lưu trữ.")

    root = Path(media_root).resolve()
    candidate = (root / cleaned).resolve()
    if not candidate.is_relative_to(root) or candidate == root:
        raise MediaSecurityError("Đường dẫn tệp vượt ra ngoài thư mục cho phép.")
    return candidate


def guess_media_mime(path: Path) -> str:
    guessed, _ = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


async def transcribe_audio(
    audio_bytes: bytes,
    *,
    mime_type: str,
    filename: str = "voice.ogg",
    settings: Settings | None = None,
    recorder: TelemetryRecorder | None = None,
    trace: TraceContext | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> str:
    """Transcribe Vietnamese voice audio via Stub or Groq Whisper large-v3."""
    cfg = settings or get_settings()
    provider = cfg.stt_provider.strip().lower()
    trace = trace or TraceContext(graph_name="inbox", node_name="transcribe_audio")

    if provider == "stub":
        if audio_bytes.startswith(b"STUB_TEXT:"):
            return audio_bytes[len(b"STUB_TEXT:"):].decode("utf-8", errors="replace").strip()
        return "Ghi chú thoại tiếng Việt: kiểm tra lại nội dung và sắp xếp công việc trong ngày."

    if provider != "groq":
        raise MediaProcessingError(f"STT provider không hỗ trợ: {provider}")
    if not cfg.groq_api_key:
        raise MediaProcessingError("Thiếu GROQ_API_KEY cho nhận diện giọng nói.")

    import time

    started = time.perf_counter()
    url = "https://api.groq.com/openai/v1/audio/transcriptions"
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS, transport=transport) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {cfg.groq_api_key}"},
                data={
                    "model": cfg.groq_whisper_model,
                    "language": "vi",
                    "prompt": WHISPER_IT_HINT_PROMPT,
                },
                files={"file": (filename, audio_bytes, mime_type)},
            )
            resp.raise_for_status()
            transcript = str(resp.json().get("text", "")).strip()
    except (httpx.HTTPError, ValueError) as exc:
        await _record_media_telemetry(
            recorder, trace, "groq", cfg.groq_whisper_model,
            int((time.perf_counter() - started) * 1000), "error", {"error": type(exc).__name__}
        )
        raise MediaProcessingError(f"Groq Whisper thất bại: {type(exc).__name__}") from exc

    await _record_media_telemetry(
        recorder, trace, "groq", cfg.groq_whisper_model,
        int((time.perf_counter() - started) * 1000), "ok", {}
    )
    if not transcript:
        raise MediaProcessingError("Groq Whisper trả về bản chép rỗng.")
    return transcript


async def analyze_image(
    image_bytes: bytes,
    *,
    mime_type: str,
    caption: str = "",
    settings: Settings | None = None,
    registry: PromptRegistry | None = None,
    recorder: TelemetryRecorder | None = None,
    trace: TraceContext | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> str:
    """Extract text/tasks from an uploaded image via Stub or Gemini multimodal."""
    cfg = settings or get_settings()
    provider = cfg.llm_provider.strip().lower()
    trace = trace or TraceContext(graph_name="inbox", node_name="analyze_image")
    reg = registry or PromptRegistry()
    tpl = reg.get("inbox_image")
    system_prompt, user_prompt = tpl.render(caption=caption or "(không có)")

    if provider == "stub":
        marker = b"STUB_TEXT:"
        if marker in image_bytes[:64]:
            _, _, extracted = image_bytes.partition(marker)
            return extracted.decode("utf-8", errors="replace").strip()
        if caption.strip():
            return f"Ảnh chụp đính kèm ({mime_type}): {caption.strip()}"
        return "Ảnh chụp màn hình đã lưu — cần kiểm tra chi tiết đầu việc trong ảnh."

    if provider != "gemini" or not cfg.gemini_api_key:
        if caption.strip():
            return caption.strip()
        raise MediaProcessingError("Thiếu cấu hình Gemini multimodal để đọc ảnh.")

    import time

    started = time.perf_counter()
    b64 = base64.b64encode(image_bytes).decode("ascii")
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": user_prompt},
                    {"inlineData": {"mimeType": mime_type, "data": b64}},
                ],
            }
        ],
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{cfg.gemini_model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_SECONDS, transport=transport) as client:
            resp = await client.post(
                url, headers={"x-goog-api-key": cfg.gemini_api_key}, json=payload
            )
            resp.raise_for_status()
            data = resp.json()
            text_out = data["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
        await _record_media_telemetry(
            recorder, trace, "gemini", cfg.gemini_model,
            int((time.perf_counter() - started) * 1000), "error", {"error": type(exc).__name__},
            prompt_name=tpl.name, prompt_version=tpl.version, prompt_hash=tpl.sha256,
        )
        raise MediaProcessingError(f"Đọc ảnh thất bại: {type(exc).__name__}") from exc

    usage = data.get("usageMetadata") or {}
    await _record_media_telemetry(
        recorder, trace, "gemini", cfg.gemini_model,
        int((time.perf_counter() - started) * 1000), "ok", {},
        tokens_in=int(usage.get("promptTokenCount", 0)),
        tokens_out=int(usage.get("candidatesTokenCount", 0)),
        prompt_name=tpl.name, prompt_version=tpl.version, prompt_hash=tpl.sha256,
    )
    return text_out


async def _record_media_telemetry(
    recorder: TelemetryRecorder | None,
    trace: TraceContext,
    provider: str,
    model: str,
    latency_ms: int,
    status: str,
    metadata: dict[str, object],
    *,
    tokens_in: int = 0,
    tokens_out: int = 0,
    prompt_name: str | None = None,
    prompt_version: str | None = None,
    prompt_hash: str | None = None,
) -> None:
    if recorder is None:
        return
    try:
        pricing = PricingTable.load()
        cost = pricing.estimate(provider, model, tokens_in, tokens_out)
        await recorder.record_llm_call(
            LLMCallRecord(
                trace_id=trace.trace_id,
                span_id=new_span_id(),
                parent_span_id=trace.parent_span_id,
                graph_name=trace.graph_name,
                node_name=trace.node_name,
                provider=provider,
                model=model,
                latency_ms=latency_ms,
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                estimated_cost_usd=cost,
                status=status,
                prompt_name=prompt_name,
                prompt_version=prompt_version,
                prompt_hash=prompt_hash,
                metadata=metadata,
            )
        )
    except Exception:
        logger.exception("Failed recording media telemetry for trace %s", trace.trace_id)


async def purge_expired_audio(
    session: AsyncSession,
    *,
    settings: Settings | None = None,
    now_utc: datetime | None = None,
    retention_days: int | None = None,
    user_id: uuid.UUID | None = None,
) -> int:
    """Delete raw audio files older than `audio_retention_days` while preserving transcripts."""
    cfg = settings or get_settings()
    now = now_utc or datetime.now(UTC)
    days = retention_days if retention_days is not None else cfg.audio_retention_days
    cutoff = now - timedelta(days=days)

    rows = await repository.list_expired_audio_rows(session, cutoff, user_id=user_id)
    purged = 0
    for row in rows:
        if row.media_path:
            try:
                path = resolve_safe_media_path(cfg.media_root, row.media_path)
                path.unlink(missing_ok=True)
            except MediaSecurityError:
                logger.warning("Skipped unsafe audio path during purge for raw %s", row.id)
        await repository.mark_audio_purged(session, row.id, now)
        purged += 1
    return purged
