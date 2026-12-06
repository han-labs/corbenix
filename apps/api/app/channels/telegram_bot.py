"""Telegram Bot Long Polling adapter with DB credential hot-reload and HITL buttons."""

import asyncio
import hmac
import logging
from typing import Literal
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
from app.modules.agent_config.service import AgentConfigService
from app.modules.approvals.schemas import PendingApprovalSchema
from app.modules.approvals.service import ApprovalService
from app.modules.inbox.schemas import InboxCaptureResponse
from app.modules.inbox.service import InboxService

logger = logging.getLogger(__name__)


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


class CorbenixTelegramBot:
    """Long-polling Telegram bot adapter loading DB credentials and supporting hot-reload."""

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

        # Refresh active DB chat ID if runtime config changed or was absent initially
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
        """Send scheduled Morning Briefing / Evening Wrap-up to the allowed user."""
        _ = kind
        if not self._running or self._application is None:
            return
        chat_id = await self._resolve_alert_chat_id()
        if chat_id is None:
            return
        await self._application.bot.send_message(chat_id=chat_id, text=message_text)

    async def send_approval_prompt(self, approval: PendingApprovalSchema) -> None:
        """Send an Inline Keyboard prompt for an interrupted approval."""
        if not self._running or self._application is None:
            return
        chat_id = await self._resolve_alert_chat_id()
        if chat_id is None:
            return
        await self._application.bot.send_message(
            chat_id=chat_id,
            text=f"Cần xác nhận:\n{approval.summary_text}",
            reply_markup=build_approval_keyboard(approval.id),
        )

    async def send_watchdog_alert(self, session: object, alert_text: str) -> None:
        """Send an observe-only 3-5s Watchdog alert to the allowed user without ever raising."""
        _ = session
        if not self._running or self._application is None:
            return
        cleaned = (alert_text or "").strip()
        if not cleaned:
            return
        try:
            chat_id = await self._resolve_alert_chat_id()
            if chat_id is None:
                return
            await self._application.bot.send_message(chat_id=chat_id, text=cleaned)
        except Exception:
            logger.exception("Failed delivering observe-only Watchdog Telegram alert.")

    async def _on_start(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        _ = context
        if not await self._is_authorized_update(update):
            return
        if update.effective_message is not None:
            await update.effective_message.reply_text(
                "Xin chào! Mình là Liod tại Corbenix.\n"
                "Bạn có thể gửi ghi chú, tin nhắn thoại, ảnh chụp hoặc chuyển tiếp tin nhắn vào đây "
                "để mình lưu vào Hộp thu thập và Bảng việc an toàn."
            )

    async def _on_message(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        _ = context
        await self.process_message_update(update)

    async def _on_callback(self, update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        _ = context
        await self.process_callback_update(update)

    async def process_message_update(self, update: Update) -> InboxCaptureResponse | None:
        """Process an incoming Telegram message; ignores unauthorized users silently."""
        user = update.effective_user
        msg = update.effective_message
        if user is None or msg is None or not await self._is_authorized_update(update):
            return None

        external_message_id = f"tg:{msg.chat_id}:{msg.message_id}"
        text = (msg.text or msg.caption or "").strip()
        media_bytes: bytes | None = None
        media_mime: str | None = None
        media_filename: str | None = None
        expected_kind: str | None = None

        if msg.voice is not None or msg.audio is not None:
            source_channel = "telegram_voice"
            expected_kind = "audio"
            audio_obj = msg.voice or msg.audio
            assert audio_obj is not None
            tg_file = await audio_obj.get_file()
            media_bytes = bytes(await tg_file.download_as_bytearray())
            media_mime = getattr(audio_obj, "mime_type", None) or "audio/ogg"
            media_filename = getattr(audio_obj, "file_name", None) or "voice.ogg"
        elif msg.photo:
            source_channel = "telegram_image"
            expected_kind = "image"
            photo = msg.photo[-1]
            tg_file = await photo.get_file()
            media_bytes = bytes(await tg_file.download_as_bytearray())
            media_mime = "image/jpeg"
            media_filename = "screenshot.jpg"
        elif getattr(msg, "forward_origin", None) is not None:
            source_channel = "telegram_forward"
        else:
            source_channel = "telegram_text"

        if not text and media_bytes is None:
            return None

        service = InboxService(
            settings=self._settings,
            session_factory=self._session_factory,
            checkpointer=self._checkpointer,
        )
        response = await service.capture(
            text=text,
            source_channel=source_channel,
            external_message_id=external_message_id,
            media_bytes=media_bytes,
            media_mime=media_mime,
            media_filename=media_filename,
            expected_media_kind=expected_kind,
        )
        if not response.deduplicated:
            await msg.reply_text(response.summary_message)
        return response

    async def process_callback_update(self, update: Update) -> str | None:
        """Process an inline approval button tap with strict allowlist & idempotency."""
        query = update.callback_query
        user = update.effective_user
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
