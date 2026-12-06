"""Telegram Bot Long Polling adapter with strict user allowlist and inline HITL buttons."""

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


def is_allowed_telegram_user(telegram_user_id: int | str | None, settings: Settings) -> bool:
    """Enforce single-user `TELEGRAM_ALLOWED_USER_ID` allowlist in constant time."""
    allowed = settings.telegram_allowed_user_id.strip()
    if not allowed or telegram_user_id is None:
        return False
    return hmac.compare_digest(str(telegram_user_id).strip(), allowed)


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
    """Long-polling Telegram bot adapter connecting messages and inline approvals to Corbenix."""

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

    @property
    def is_running(self) -> bool:
        return self._running

    async def start(self) -> bool:
        """Start Telegram Long Polling if `TELEGRAM_BOT_TOKEN` is configured; skip cleanly otherwise."""
        token = self._settings.telegram_bot_token.strip()
        if not token:
            logger.info("TELEGRAM_BOT_TOKEN trống; bỏ qua khởi chạy Telegram Long Polling.")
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

        await app.initialize()
        await app.start()
        if app.updater is not None:
            await app.updater.start_polling(drop_pending_updates=False)
        self._application = app
        self._running = True
        logger.info("Telegram Long Polling đã khởi động.")
        return True

    async def stop(self) -> None:
        if self._application is None:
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

    async def send_rhythm_message(self, kind: str, message_text: str) -> None:
        """Send scheduled Morning Briefing / Evening Wrap-up to the allowed user."""
        if not self._running or self._application is None:
            return
        chat_id = self._settings.telegram_allowed_user_id.strip()
        if not chat_id:
            return
        await self._application.bot.send_message(chat_id=int(chat_id), text=message_text)

    async def send_approval_prompt(self, approval: PendingApprovalSchema) -> None:
        """Send an Inline Keyboard prompt for an interrupted approval."""
        if not self._running or self._application is None:
            return
        chat_id = self._settings.telegram_allowed_user_id.strip()
        if not chat_id:
            return
        await self._application.bot.send_message(
            chat_id=int(chat_id),
            text=f"Cần xác nhận:\n{approval.summary_text}",
            reply_markup=build_approval_keyboard(approval.id),
        )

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
                self._settings.telegram_allowed_user_id.strip()
                or self._settings.telegram_allowed_chat_id.strip()
            )
        if not raw_chat:
            return None
        try:
            return int(raw_chat)
        except ValueError:
            logger.warning("Configured Telegram chat ID %r is not numeric.", raw_chat)
            return None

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
        user = update.effective_user
        if user is None or not is_allowed_telegram_user(user.id, self._settings):
            return
        if update.effective_message is not None:
            await update.effective_message.reply_text(
                "Corbenix đã sẵn sàng. Bạn có thể gửi ghi chú, tin nhắn thoại, ảnh chụp hoặc chuyển tiếp tin nhắn vào đây."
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
        if user is None or msg is None or not is_allowed_telegram_user(user.id, self._settings):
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
        if query is None or user is None or not is_allowed_telegram_user(user.id, self._settings):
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
