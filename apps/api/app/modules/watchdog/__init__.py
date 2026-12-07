"""Watchdog module: Phase 2 Async Watchdog engine, WebSocket pushes & alert hooks."""

from app.modules.watchdog.service import (
    WatchdogNotifier,
    WatchdogService,
    get_watchdog_notifier,
    set_watchdog_notifier,
)
from app.modules.watchdog.ws_manager import WatchdogWsManager, watchdog_ws_manager

__all__ = [
    "WatchdogNotifier",
    "WatchdogService",
    "WatchdogWsManager",
    "get_watchdog_notifier",
    "set_watchdog_notifier",
    "watchdog_ws_manager",
]
