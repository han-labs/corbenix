"""Telegram Bot Long Polling adapter synced with Liod 3-tier brain, DB hot-reload & HITL buttons."""

import asyncio
from datetime import UTC, datetime
import hmac
import inspect
import logging
import re
from typing import Any, Literal
import uuid

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

from app.config import Settings, get_settings
from app.core.db import AsyncSessionLocal
from app.core.telemetry import TraceContext
from app.modules.agent_chat.schemas import ChatSendRequest
from app.modules.agent_chat.service import AgentChatService
from app.modules.agent_config import repository as agent_cfg_repo
from app.modules.agent_config.service import AgentConfigService, decrypt_secret
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.approvals.service import ApprovalService
from app.modules.inbox import media_service, repository as inbox_repo
from app.modules.inbox.schemas import InboxCaptureResponse
from app.modules.inbox.service import InboxService
from app.modules.telemetry.service import TelemetryService

logger = logging.getLogger(__name__)
_TELEGRAM_BOT_URL_RE = re.compile(r"(https?://api\.telegram\.org/bot)([^/\s\"']+)")


class _BotTokenLogFilter(logging.Filter):
    """Redact `/bot<token>` segments from third-party HTTP logs so tokens never leak to stdout."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
            if "/bot" in rendered:
                record.msg = _TELEGRAM_BOT_URL_RE.sub(r"\1[REDACTED]", rendered)
                record.args = None
        except Exception:
            pass
        return True


def _install_telegram_log_redactor() -> None:
    """Attach idempotent bot-token redaction filter to HTTP/Telegram loggers and root handlers."""
    for name in ("httpx", "httpx._client", "httpcore", "telegram"):
        target_logger = logging.getLogger(name)
        if not any(isinstance(flt, _BotTokenLogFilter) for flt in target_logger.filters):
            target_logger.addFilter(_BotTokenLogFilter())
    for handler in logging.getLogger().handlers:
        if not any(isinstance(flt, _BotTokenLogFilter) for flt in handler.filters):
            handler.addFilter(_BotTokenLogFilter())


_install_telegram_log_redactor()


_APPROVAL_ACTION_LABELS_VI: dict[str, str] = {
    "delete_task": "Xóa công việc",
    "reschedule_task": "Dời hạn công việc",
    "update_task": "Cập nhật công việc",
}


def format_liod_telegram_reply(text: str, *, is_relay: bool = False) -> str:
    """Format Liod Telegram text or relay notes with a compact `🛡️` shield header."""
    cleaned = (text or "").strip() or "Mình đã tiếp nhận tin nhắn của bạn."
    if cleaned.startswith("🛡️"):
        return cleaned[:4000]
    prefix = "🛡️ Liod · Ghi chú" if is_relay else "🛡️ Liod"
    return f"{prefix}\n{cleaned}"[:4000]


def is_allowed_telegram_user(
    telegram_user_id: int | str | None,
    settings: Settings,
    *,
    chat_id: int | str | None = None,
    db_chat_id: str | None = None,
) -> bool:
    """Enforce single-user allowlist from `.env` or persisted DB `telegram_chat_id`."""
    candidates = [
        val
        for val in (
            settings.telegram_allowed_user_id.strip(),
            settings.telegram_allowed_chat_id.strip(),
            (db_chat_id or "").strip(),
        )
        if val
    ]
    if not candidates:
        return False

    probes = [
        str(val).strip()
        for val in (telegram_user_id, chat_id)
        if val is not None and str(val).strip()
    ]
    if not probes:
        return False

    for probe in probes:
        for allowed in candidates:
            if hmac.compare_digest(probe, allowed):
                return True
    return False


def build_approval_keyboard(approval_id: uuid.UUID | str) -> InlineKeyboardMarkup:
    """Build Inline Keyboard containing ONLY the `approval_id` UUID (never `thread_id`)."""
    aid = str(uuid.UUID(str(approval_id)))
    return InlineKeyboardMarkup(
        [
            [
                InlineKeyboardButton("Phê duyệt", callback_data=f"ok:{aid}"),
                InlineKeyboardButton("Từ chối", callback_data=f"no:{aid}"),
            ]
        ]
    )


def parse_callback_data(data: str) -> tuple[Literal["approved", "rejected"], uuid.UUID]:
    """Parse `ok:<uuid>` / `no:<uuid>` callback payloads strictly by approval UUID."""
    raw = (data or "").strip()
    if ":" not in raw:
        raise ValueError("Invalid callback payload.")
    verb, id_part = raw.split(":", 1)
    if verb in ("ok", "approve"):
        decision: Literal["approved", "rejected"] = "approved"
    elif verb in ("no", "reject"):
        decision = "rejected"
    else:
        raise ValueError(f"Unsupported callback action: {verb}")
    return decision, uuid.UUID(id_part)


def _reply_supports_markup(reply_fn: Any) -> bool:
    try:
        params = inspect.signature(reply_fn).parameters.values()
        return any(
            p.name == "reply_markup" or p.kind == inspect.Parameter.VAR_KEYWORD
            for p in params
        )
    except (TypeError, ValueError):
        return False


class CorbenixTelegramBot:
    """Long-polling Telegram bot adapter unified with Liod 3-tier memory & tools."""

    def __init__(
        self,
        settings: Settings | None = None,
        *,
        session_factory: async_sessionmaker[AsyncSession] = AsyncSessionLocal,
        checkpointer: AsyncPostgresSaver | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._session_factory = session_factory
        self._checkpointer = checkpointer
        self._application: Application | None = None
        self._running = False
        self._active_chat_id: str = ""
        self._lifecycle_lock = asyncio.Lock()

    @property
    def is_running(self) -> bool:
        return self._running

    async def _resolve_runtime_credentials(self) -> tuple[bool, str, str]:
        env_token = self._settings.telegram_bot_token.strip()
        env_chat = (
            self._settings.telegram_allowed_user_id.strip()
            or self._settings.telegram_allowed_chat_id.strip()
        )
        try:
            async with self._session_factory() as db:
                return await AgentConfigService(
                    db, settings=self._settings
                ).get_telegram_runtime_credentials()
        except Exception:
            logger.debug("AgentConfig Telegram credential lookup skipped.", exc_info=True)
            return bool(env_token), env_token, env_chat

    async def _resolve_media_settings(self, user_id: uuid.UUID) -> Settings:
        """Resolve DB-stored Groq STT credentials cleanly with `.env` fallback."""
        try:
            async with self._session_factory() as db:
                row = await agent_cfg_repo.get_by_user(db, user_id)
                if row is not None:
                    db_stt_key = (
                        decrypt_secret(
                            row.stt_api_key_encrypted, self._settings.corbenix_api_token
                        )
                        or ""
                    ).strip()
                    updates: dict[str, Any] = {
                        "stt_provider": row.stt_provider,
                        "groq_whisper_model": row.stt_model or self._settings.groq_whisper_model,
                    }
                    if db_stt_key:
                        updates["groq_api_key"] = db_stt_key
                    return self._settings.model_copy(update=updates)
        except Exception:
            logger.debug("DB STT credential lookup skipped.", exc_info=True)
        return self._settings

    async def _start_unlocked(self) -> bool:
        if self._running:
            return True

        enabled, token, chat_id = await self._resolve_runtime_credentials()
        self._active_chat_id = chat_id
        if not enabled or not token:
            logger.info(
                "Telegram Bot chưa bật hoặc thiếu Bot Token (enabled=%s); bỏ qua khởi chạy Long Polling.",
                enabled,
            )
            return False

        _install_telegram_log_redactor()
        app = Application.builder().token(token).build()
        app.add_handler(CommandHandler(["start", "help"], self._on_start))
        app.add_handler(
            MessageHandler(
                filters.TEXT | filters.VOICE | filters.AUDIO | filters.PHOTO,
                self._on_message,
            )
        )
        app.add_handler(CallbackQueryHandler(self._on_callback))

        try:
            await app.initialize()
            await app.start()
            if app.updater is not None:
                await app.updater.start_polling(drop_pending_updates=False)
            self._application = app
            self._running = True
            logger.info("Telegram Long Polling đã khởi động (DB/env runtime credentials).")
            return True
        except Exception as exc:
            logger.warning(
                "Không thể khởi động Telegram Long Polling (%s); API vẫn hoạt động bình thường.",
                type(exc).__name__,
            )
            try:
                if app.running:
                    await app.stop()
                await app.shutdown()
            except Exception:
                pass
            self._application = None
            self._running = False
            return False

    async def _stop_unlocked(self) -> None:
        if self._application is None:
            self._running = False
            return
        try:
            if self._application.updater is not None and self._application.updater.running:
                await self._application.updater.stop()
            if self._application.running:
                await self._application.stop()
            await self._application.shutdown()
        finally:
            self._application = None
            self._running = False

    async def start(self) -> bool:
        """Start Telegram Long Polling from persisted DB `agent_configs` or `.env` fallback."""
        async with self._lifecycle_lock:
            return await self._start_unlocked()

    async def stop(self) -> None:
        async with self._lifecycle_lock:
            await self._stop_unlocked()

    async def reload(self) -> bool:
        """Hot-reload Telegram polling cleanly when `PUT /api/v1/agent-config` changes Telegram."""
        async with self._lifecycle_lock:
            await self._stop_unlocked()
            return await self._start_unlocked()

    async def _resolve_alert_chat_id(self) -> int | None:
        raw_chat = ""
        try:
            async with self._session_factory() as db:
                cfg = await AgentConfigService(db, settings=self._settings).get_config()
                if cfg.telegram_chat_id and cfg.telegram_chat_id.strip():
                    raw_chat = cfg.telegram_chat_id.strip()
        except Exception:
            logger.debug("AgentConfig Telegram chat lookup skipped.", exc_info=True)

        if not raw_chat:
            raw_chat = (
                self._active_chat_id
                or self._settings.telegram_allowed_user_id.strip()
                or self._settings.telegram_allowed_chat_id.strip()
            )
        if not raw_chat:
            return None
        try:
            return int(raw_chat)
        except ValueError:
            logger.warning("Configured Telegram chat ID %r is not numeric.", raw_chat)
            return None

    async def _is_authorized_update(self, update: Update) -> bool:
        user = getattr(update, "effective_user", None)
        chat = getattr(update, "effective_chat", None)
        user_id = getattr(user, "id", None) if user is not None else None
        chat_id = getattr(chat, "id", None) if chat is not None else None

        if is_allowed_telegram_user(
            user_id,
            self._settings,
            chat_id=chat_id,
            db_chat_id=self._active_chat_id,
        ):
            return True

        _enabled, _token, fresh_chat = await self._resolve_runtime_credentials()
        if fresh_chat:
            self._active_chat_id = fresh_chat
            return is_allowed_telegram_user(
                user_id,
                self._settings,
                chat_id=chat_id,
                db_chat_id=fresh_chat,
            )
        return False

    async def send_rhythm_message(self, kind: str, message_text: str) -> None:
        """Send scheduled Morning Briefing, Evening Wrap-up, or Liod relay note to allowed user."""
        if not self._running or self._application is None:
            return
        chat_id = await self._resolve_alert_chat_id()
        if chat_id is None:
            return
        outgoing = (
            format_liod_telegram_reply(message_text, is_relay=True)
            if kind == "relay"
            else message_text
        )
        await self._application.bot.send_message(chat_id=chat_id, text=outgoing)

    async def send_approval_prompt(self, approval: PendingApprovalSchema) -> None:
        """Send a compact `📋 Bảng việc` Inline Keyboard prompt for an interrupted approval."""
        if not self._running or self._application is None:
            return
        chat_id = await self._resolve_alert_chat_id()
        if chat_id is None:
            return
        action_label = _APPROVAL_ACTION_LABELS_VI.get(
            approval.action_type, approval.action_type
        )
        prompt_text = (
            f"📋 Bảng việc · Cần duyệt ({action_label})\n"
            f"{approval.summary_text}\n"
            "Chọn Phê duyệt hoặc Từ chối bên dưới."
        )
        await self._application.bot.send_message(
            chat_id=chat_id,
            text=prompt_text,
            reply_markup=build_approval_keyboard(approval.id),
        )

    async def send_watchdog_alert(self, session: object, alert_text: str) -> bool:
        """Send an observe-only 3-5s Watchdog alert to the allowed user without ever raising."""
        _ = session
        if not self._running or self._application is None:
            return False
        cleaned = (alert_text or "").strip()
        if not cleaned:
            return False
        try:
            chat_id = await self._resolve_alert_chat_id()
            if chat_id is None:
                return False
            await self._application.bot.send_message(chat_id=chat_id, text=cleaned)
            return True
        except Exception:
            logger.exception("Failed delivering observe-only Watchdog Telegram alert.")
            return False

    async def _on_start(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        _ = context
        if not await self._is_authorized_update(update):
            return
        if update.effective_message is not None:
            await update.effective_message.reply_text(
                "🛡️ Liod · Trợ lý Corbenix\n"
                "Chào bạn! Mình đồng bộ trực tiếp với bảng việc.\n"
                "Nhắn tin hoặc gửi thoại để thêm việc, hỏi ưu tiên hôm nay, "
                "tra cứu ghi chú hay duyệt thay đổi an toàn."
            )

    async def _on_message(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        _ = context
        await self.process_message_update(update)

    async def _on_callback(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        _ = context
        await self.process_callback_update(update)

    async def _reply_with_optional_approvals(
        self, msg: Any, reply_text: str, approval_ids: list[str]
    ) -> None:
        capped = (reply_text or "").strip()[:4000] or "Mình đã tiếp nhận tin nhắn của bạn."
        supports_markup = _reply_supports_markup(msg.reply_text)
        if approval_ids and supports_markup:
            await msg.reply_text(
                capped,
                reply_markup=build_approval_keyboard(approval_ids[0]),
            )
            for extra_aid in approval_ids[1:]:
                await msg.reply_text(
                    "Cần xác nhận thêm:",
                    reply_markup=build_approval_keyboard(extra_aid),
                )
            return

        await msg.reply_text(capped)
        if approval_ids and self._application is not None:
            for aid in approval_ids:
                try:
                    await self._application.bot.send_message(
                        chat_id=msg.chat_id,
                        text="Xác nhận đề xuất của Liod:",
                        reply_markup=build_approval_keyboard(aid),
                    )
                except Exception:
                    logger.debug("Follow-up approval keyboard send skipped.", exc_info=True)

    async def _run_unified_liod_channel(
        self,
        *,
        text: str,
        source_channel: Literal["telegram_text", "telegram_voice"],
        external_message_id: str,
        media_bytes: bytes | None,
        media_mime: str | None,
        media_filename: str | None,
        msg: Any,
    ) -> InboxCaptureResponse:
        uid = self._settings.corbenix_default_user_id
        now = datetime.now(UTC)

        stored_media: media_service.StoredMedia | None = None
        if media_bytes is not None:
            stored_media = media_service.validate_and_store_media(
                media_root=self._settings.media_root,
                content=media_bytes,
                mime_type=media_mime,
                filename=media_filename,
                expected_kind="audio",
            )

        # INV-1 Zero-Drop: persist & dedupe `inbox_raw` before STT/Liod execution
        async with self._session_factory() as pre_session:
            raw_row, created = await inbox_repo.create_inbox_raw(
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
        media_error: str | None = None
        if stored_media and media_bytes is not None:
            media_settings = await self._resolve_media_settings(uid)
            async with self._session_factory() as media_session:
                telemetry = TelemetryService(
                    media_session, user_id=uid, timezone=self._settings.timezone
                )
                try:
                    transcript_text = await media_service.transcribe_audio(
                        media_bytes,
                        mime_type=stored_media.mime_type,
                        filename=media_filename or "voice.ogg",
                        settings=media_settings,
                        recorder=telemetry,
                        trace=TraceContext(graph_name="inbox", node_name="transcribe_audio"),
                    )
                    await inbox_repo.update_inbox_raw_status(
                        media_session,
                        raw_id=raw_id,
                        user_id=uid,
                        processing_status="pending",
                        transcript_text=transcript_text,
                    )
                except Exception as exc:
                    media_error = f"{type(exc).__name__}: {exc}"
                    logger.warning(
                        "Telegram voice transcription fallback for %s: %s", raw_id, exc
                    )
                await media_session.commit()

        if media_error and not text:
            async with self._session_factory() as fb_session:
                await inbox_repo.insert_inbox_task(
                    fb_session,
                    user_id=uid,
                    raw_inbox_id=raw_id,
                    title="Kiểm tra tin nhắn thoại mới từ Telegram",
                    description=f"Không thể chép âm thanh tự động ({media_error}). Tệp gốc đã được lưu an toàn.",
                    life_area="work",
                    due_at=None,
                    now=now,
                    inbox_unreviewed=True,
                )
                await inbox_repo.update_inbox_raw_status(
                    fb_session,
                    raw_id=raw_id,
                    user_id=uid,
                    processing_status="fallback_raw",
                    error_message=media_error,
                )
                await fb_session.commit()
            fb_summary = "Mình đã lưu tệp ghi âm vào hộp thư để bạn xem lại (tạm thời chưa chép âm thanh được)."
            await self._reply_with_optional_approvals(
                msg, format_liod_telegram_reply(fb_summary), []
            )
            return InboxCaptureResponse(
                raw_id=raw_id,
                processing_status="fallback_raw",
                summary_message=fb_summary,
                tasks_created=1,
                context_items_created=0,
                pending_approval_ids=[],
                deduplicated=False,
            )

        effective_text = (
            f"{text}\n{transcript_text}".strip()
            if (text and transcript_text and text != transcript_text)
            else (transcript_text or text)
        ).strip()

        async with self._session_factory() as chat_session:
            turn = await AgentChatService(
                chat_session, settings=self._settings, user_id=uid
            ).send_message(
                ChatSendRequest(message=effective_text, thread_id="telegram"),
                memory_source="telegram",
            )

        final_status: Literal["processed", "awaiting_approval"] = (
            "awaiting_approval" if turn.approval_created else "processed"
        )
        async with self._session_factory() as st_session:
            await inbox_repo.update_inbox_raw_status(
                st_session,
                raw_id=raw_id,
                user_id=uid,
                processing_status=final_status,
            )
            await st_session.commit()

        approval_id_strs = [str(aid) for aid in (turn.assistant_message.approval_ids or [])]
        await self._reply_with_optional_approvals(
            msg,
            format_liod_telegram_reply(turn.assistant_message.content),
            approval_id_strs,
        )
        return InboxCaptureResponse(
            raw_id=raw_id,
            processing_status=final_status,
            summary_message=turn.assistant_message.content,
            tasks_created=turn.tasks_created,
            context_items_created=turn.context_items_created,
            pending_approval_ids=[uuid.UUID(aid) for aid in approval_id_strs],
            deduplicated=False,
        )

    async def process_message_update(self, update: Update) -> InboxCaptureResponse | None:
        """Process an incoming Telegram message; ignores unauthorized users silently."""
        user = getattr(update, "effective_user", None)
        msg = getattr(update, "effective_message", None)
        if user is None or msg is None or not await self._is_authorized_update(update):
            return None

        external_message_id = f"tg:{msg.chat_id}:{msg.message_id}"
        text = (msg.text or msg.caption or "").strip()
        media_bytes: bytes | None = None
        media_mime: str | None = None
        media_filename: str | None = None

        if msg.voice is not None or msg.audio is not None:
            audio_obj = msg.voice or msg.audio
            assert audio_obj is not None
            tg_file = await audio_obj.get_file()
            media_bytes = bytes(await tg_file.download_as_bytearray())
            media_mime = getattr(audio_obj, "mime_type", None) or "audio/ogg"
            media_filename = getattr(audio_obj, "file_name", None) or "voice.ogg"
            return await self._run_unified_liod_channel(
                text=text,
                source_channel="telegram_voice",
                external_message_id=external_message_id,
                media_bytes=media_bytes,
                media_mime=media_mime,
                media_filename=media_filename,
                msg=msg,
            )

        if msg.photo:
            photo = msg.photo[-1]
            tg_file = await photo.get_file()
            media_bytes = bytes(await tg_file.download_as_bytearray())
            service = InboxService(
                settings=self._settings,
                session_factory=self._session_factory,
                checkpointer=self._checkpointer,
            )
            response = await service.capture(
                text=text,
                source_channel="telegram_image",
                external_message_id=external_message_id,
                media_bytes=media_bytes,
                media_mime="image/jpeg",
                media_filename="screenshot.jpg",
                expected_media_kind="image",
            )
            if not response.deduplicated:
                await self._reply_with_optional_approvals(
                    msg,
                    response.summary_message,
                    [str(a) for a in response.pending_approval_ids],
                )
            return response

        if getattr(msg, "forward_origin", None) is not None:
            if not text:
                return None
            service = InboxService(
                settings=self._settings,
                session_factory=self._session_factory,
                checkpointer=self._checkpointer,
            )
            response = await service.capture(
                text=text,
                source_channel="telegram_forward",
                external_message_id=external_message_id,
            )
            if not response.deduplicated:
                await self._reply_with_optional_approvals(
                    msg,
                    response.summary_message,
                    [str(a) for a in response.pending_approval_ids],
                )
            return response

        if not text:
            return None

        return await self._run_unified_liod_channel(
            text=text,
            source_channel="telegram_text",
            external_message_id=external_message_id,
            media_bytes=None,
            media_mime=None,
            media_filename=None,
            msg=msg,
        )

    async def process_callback_update(self, update: Update) -> str | None:
        """Process an inline approval button tap with strict allowlist & idempotency."""
        query = getattr(update, "callback_query", None)
        user = getattr(update, "effective_user", None)
        if query is None or user is None or not await self._is_authorized_update(update):
            return None

        try:
            decision, approval_id = parse_callback_data(query.data or "")
        except ValueError:
            await query.answer("Mã yêu cầu không hợp lệ.", show_alert=False)
            return "invalid"

        async with self._session_factory() as session:
            outcome = await ApprovalService(
                session,
                settings=self._settings,
                user_id=self._settings.corbenix_default_user_id,
            ).resolve_approval(approval_id, decision=decision, source="telegram")

        if outcome.outcome == "resolved":
            label = "Đã phê duyệt và thực hiện." if decision == "approved" else "Đã từ chối đề xuất."
            await query.answer(label)
            if query.message is not None and outcome.approval is not None:
                await query.edit_message_text(
                    f"{label}\n({outcome.approval.summary_text})"
                )
            return "resolved"

        if outcome.outcome == "expired":
            await query.answer("Đề xuất này đã hết hạn sau 24 giờ.", show_alert=True)
            return "expired"

        if outcome.outcome in ("already_resolved", "in_progress"):
            await query.answer("Đề xuất này đã được xử lý trước đó.")
            return "already_resolved"

        await query.answer("Không tìm thấy đề xuất.")
        return "not_found"
