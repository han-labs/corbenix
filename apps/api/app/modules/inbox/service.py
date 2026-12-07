"""Inbox service: Zero-Drop pre-LLM commit, multimodal dispatch, and provenance queries."""

from datetime import UTC, datetime
import logging
import uuid

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import Settings, get_settings
from app.core.db import AsyncSessionLocal
from app.core.llm_router import LLMRouter
from app.core.telemetry import TraceContext
from app.modules.inbox import media_service, repository
from app.modules.inbox.graph import ApprovalNotifier, InboxGraph
from app.modules.inbox.models import InboxRaw
from app.modules.inbox.schemas import InboxCaptureResponse, InboxRawRecordSchema
from app.modules.telemetry.service import TelemetryService

logger = logging.getLogger(__name__)


class InboxNotFoundError(LookupError):
    """Requested `inbox_raw` record does not exist for this user."""


class InboxService:
    """Orchestrates pre-LLM raw commits, media handling, and `InboxGraph` execution."""

    def __init__(
        self,
        *,
        settings: Settings | None = None,
        router: LLMRouter | None = None,
        session_factory: async_sessionmaker[AsyncSession] = AsyncSessionLocal,
        checkpointer: AsyncPostgresSaver | None = None,
        approval_notifier: ApprovalNotifier | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._router = router
        self._session_factory = session_factory
        self._checkpointer = checkpointer
        self._approval_notifier = approval_notifier

    async def capture(
        self,
        *,
        text: str = "",
        source_channel: str = "web",
        external_message_id: str | None = None,
        media_bytes: bytes | None = None,
        media_mime: str | None = None,
        media_filename: str | None = None,
        expected_media_kind: str | None = None,
        user_id: uuid.UUID | None = None,
        now_utc: datetime | None = None,
    ) -> InboxCaptureResponse:
        """Capture text/voice/image/forward through the Zero-Drop pipeline."""
        uid = user_id or self._settings.corbenix_default_user_id
        now = now_utc or datetime.now(UTC)

        stored_media: media_service.StoredMedia | None = None
        if media_bytes is not None:
            stored_media = media_service.validate_and_store_media(
                media_root=self._settings.media_root,
                content=media_bytes,
                mime_type=media_mime,
                filename=media_filename,
                expected_kind=expected_media_kind,
            )

        # INV-1: Persist and commit `inbox_raw` in an isolated transaction BEFORE any AI/LLM call.
        async with self._session_factory() as pre_session:
            raw_row, created = await repository.create_inbox_raw(
                pre_session,
                user_id=uid,
                source_channel=source_channel,
                external_message_id=external_message_id,
                raw_text=text,
                media_path=stored_media.relative_path if stored_media else None,
                media_kind=stored_media.media_kind if stored_media else "none",
                processing_status="pending",
            )
            await pre_session.commit()
            raw_id = raw_row.id
            existing_status = raw_row.processing_status

        if not created:
            return InboxCaptureResponse(
                raw_id=raw_id,
                processing_status=existing_status,  # type: ignore[arg-type]
                summary_message="Tin nhắn này đã được tiếp nhận trước đó.",
                tasks_created=0,
                context_items_created=0,
                pending_approval_ids=[],
                deduplicated=True,
            )

        transcript_text: str | None = None
        image_context: str | None = None
        media_error: str | None = None

        if stored_media and media_bytes is not None:
            async with self._session_factory() as media_session:
                telemetry = TelemetryService(
                    media_session, user_id=uid, timezone=self._settings.timezone
                )
                try:
                    if stored_media.media_kind == "audio":
                        transcript_text = await media_service.transcribe_audio(
                            media_bytes,
                            mime_type=stored_media.mime_type,
                            filename=media_filename or "voice.ogg",
                            settings=self._settings,
                            recorder=telemetry,
                            trace=TraceContext(graph_name="inbox", node_name="transcribe_audio"),
                        )
                        await repository.update_inbox_raw_status(
                            media_session,
                            raw_id=raw_id,
                            user_id=uid,
                            processing_status="pending",
                            transcript_text=transcript_text,
                        )
                    elif stored_media.media_kind == "image":
                        image_context = await media_service.analyze_image(
                            media_bytes,
                            mime_type=stored_media.mime_type,
                            caption=text,
                            settings=self._settings,
                            recorder=telemetry,
                            trace=TraceContext(graph_name="inbox", node_name="analyze_image"),
                        )
                except Exception as exc:
                    media_error = f"{type(exc).__name__}: {exc}"
                    logger.warning("Multimodal preprocessing degraded to fallback for %s: %s", raw_id, exc)
                await media_session.commit()

        if media_error and not text.strip():
            # Media processing failed without caption: fail-open raw-backed task, zero drop.
            async with self._session_factory() as fb_session:
                await repository.insert_inbox_task(
                    fb_session,
                    user_id=uid,
                    raw_inbox_id=raw_id,
                    title="Kiểm tra tệp đính kèm mới từ hộp thư",
                    description=f"Không thể phân tích tệp tự động ({media_error}). Tệp gốc đã được lưu an toàn.",
                    life_area="work",
                    due_at=None,
                    now=now,
                    inbox_unreviewed=True,
                )
                await repository.update_inbox_raw_status(
                    fb_session,
                    raw_id=raw_id,
                    user_id=uid,
                    processing_status="fallback_raw",
                    error_message=media_error,
                )
                await fb_session.commit()
            return InboxCaptureResponse(
                raw_id=raw_id,
                processing_status="fallback_raw",
                summary_message="Đã lưu tệp gốc vào hộp thư để bạn xem lại (xử lý tự động tạm gián đoạn).",
                tasks_created=1,
                context_items_created=0,
            )

        graph = InboxGraph(
            settings=self._settings,
            router=self._router,
            session_factory=self._session_factory,
            approval_notifier=self._approval_notifier,
        )
        result = await graph.run_capture(
            raw_id=raw_id,
            user_id=uid,
            source_channel=source_channel,
            raw_text=text,
            transcript_text=transcript_text,
            image_context=image_context,
            now_utc=now,
            checkpointer=self._checkpointer,
        )
        approval_id_str = result.get("pending_approval_id")
        return InboxCaptureResponse(
            raw_id=raw_id,
            processing_status=result.get("processing_status", "processed"),
            summary_message=result.get("summary_message", "Đã lưu vào hộp thư."),
            tasks_created=len(result.get("created_task_ids") or []),
            context_items_created=len(result.get("created_context_ids") or []),
            pending_approval_ids=[uuid.UUID(approval_id_str)] if approval_id_str else [],
            deduplicated=False,
        )

    async def get_raw_record(
        self, session: AsyncSession, raw_id: uuid.UUID, user_id: uuid.UUID | None = None
    ) -> InboxRawRecordSchema:
        uid = user_id or self._settings.corbenix_default_user_id
        row = await repository.get_inbox_raw(session, uid, raw_id)
        if row is None:
            raise InboxNotFoundError("Không tìm thấy bản ghi hộp thư.")
        return self.to_schema(row)

    @staticmethod
    def to_schema(row: InboxRaw) -> InboxRawRecordSchema:
        return InboxRawRecordSchema(
            id=row.id,
            source_channel=row.source_channel,  # type: ignore[arg-type]
            external_message_id=row.external_message_id,
            raw_text=row.raw_text,
            transcript_text=row.transcript_text,
            has_media=bool(row.media_path and row.media_purged_at is None),
            media_kind=row.media_kind,  # type: ignore[arg-type]
            media_purged_at=row.media_purged_at,
            processing_status=row.processing_status,  # type: ignore[arg-type]
            error_message=row.error_message,
            created_at=row.created_at,
        )
