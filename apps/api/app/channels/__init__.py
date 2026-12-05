"""External channel adapters (Telegram Bot Long Polling)."""

from app.channels.telegram_bot import CorbenixTelegramBot, is_allowed_telegram_user, parse_callback_data

__all__ = ["CorbenixTelegramBot", "is_allowed_telegram_user", "parse_callback_data"]
