"""Watchdog domain service: ingestion, anti-spam dedup, smart stalled sweep, and realtime pushes."""

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.modules.watchdog.models import WatcherSession
from app.modules.watchdog.schemas import (
    WatcherSessionSchema,
    WatchdogDeleteResponse,
    WatchdogEventInput,
    WatchdogEventResponse,
    WatchdogStateSchema,
)
from app.modules.watchdog.ws_manager import WatchdogWsManager, watchdog_ws_manager

logger = logging.getLogger(__name__)

WatchdogNotifier = Callable[[WatcherSessionSchema, str], Awaitable[None]]

DEFAULT_COOLDOWN_SECONDS = 300
DEFAULT_STALLED_SECONDS = 480
LONG_COMMAND_STALLED_SECONDS = 1200

LONG_COMMAND_HINTS: tuple[str, ...] = (
    "[long_command]",
    "pytest",
    "docker build",
    "npm run build",
    "cargo build",
    "gradle",
    "compiling",
)

ALERTABLE_STATUSES: frozenset[str] = frozenset(
    {"done", "waiting_approval", "error", "stalled"}
)
REPEAT_COOLDOWN_STATUSES: frozenset[str] = frozenset({"error", "stalled"})

_watchdog_notifier: WatchdogNotifier | None = None


class SessionNotFoundError(LookupError):
    """Raised when attempting to delete/dismiss an unknown watcher session key."""


def set_watchdog_notifier(fn: WatchdogNotifier | None) -> None:
    """Register or clear an async delivery callback `(session, alert_text)` (wired in T-017)."""
    global _watchdog_notifier
    _watchdog_notifier = fn


def get_watchdog_notifier() -> WatchdogNotifier | None:
    """Return the currently registered watchdog alert callback, if any."""
    return _watchdog_notifier


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def is_long_running_summary(summary: str | None) -> bool:
    """Return True if summary signals an intentionally long build/compile/test command."""
    if not summary:
        return False
    lowered = summary.lower()
    return any(hint in lowered for hint in LONG_COMMAND_HINTS)


def should_notify(
    prev_notified_status: str | None,
    new_status: str,
    last_notified_at: datetime | None,
    now: datetime,
    *,
    cooldown_seconds: int = DEFAULT_COOLDOWN_SECONDS,
) -> bool:
    """Apply BR-03 / F2.1 anti-spam notification deduplication and repeat cooldown rules."""
    if new_status == "running" or new_status not in ALERTABLE_STATUSES:
        return False
    if prev_notified_status != new_status:
        return True
    if new_status not in REPEAT_COOLDOWN_STATUSES:
        return False
    if last_notified_at is None:
        return True
    elapsed = (_ensure_utc(now) - _ensure_utc(last_notified_at)).total_seconds()
    return elapsed >= cooldown_seconds


def format_alert_text(
    tool_name: str,
    project_name: str | None,
    status: str,
    summary: str | None,
) -> str:
    """Build a crisp 3-5 second Vietnamese Watchdog alert summary for an alertable status."""
    project_label = project_name or "dự án cục bộ"
    clean_summary = (summary or "").replace("[long_command]", "").strip()
    if len(clean_summary) > 160:
        clean_summary = f"{clean_summary[:157].rstrip()}..."
    detail = f": {clean_summary}" if clean_summary else ""

    if status == "done":
        return f"[{tool_name} · {project_label}] Đã hoàn tất{detail}."
    if status == "waiting_approval":
        return f"[{tool_name} · {project_label}] Đang chờ duyệt thao tác{detail}. Cần kiểm tra xác nhận."
    if status == "error":
        return f"[{tool_name} · {project_label}] Gặp lỗi khi thực thi{detail}. Cần kiểm tra xử lý."
    if status == "stalled":
        return f"[{tool_name} · {project_label}] Có dấu hiệu dừng phản hồi{detail}. Cần kiểm tra phiên."
    return f"[{tool_name} · {project_label}] Trạng thái {status}{detail}."


def _normalize_event_summary(summary: str | None, *, is_long_command: bool) -> str | None:
    if not is_long_command:
        return summary
    if summary and is_long_running_summary(summary):
        return summary[:1000]
    prefixed = f"[long_command] {summary}" if summary else "[long_command]"
    return prefixed[:1000]


def _to_schema(row: WatcherSession) -> WatcherSessionSchema:
    return WatcherSessionSchema(
        id=row.id,
        tool_name=row.tool_name,
        session_key=row.session_key,
        project_name=row.project_name,
        status=row.status,
        summary=row.summary,
        last_heartbeat_at=row.last_heartbeat_at,
    )


async def _dispatch_notifier(session: WatcherSessionSchema, alert_text: str) -> None:
    notifier = _watchdog_notifier
    if notifier is None:
        return
    try:
        await notifier(session, alert_text)
    except Exception:
        logger.exception(
            "Watchdog notifier callback failed for session %s (%s)",
            session.session_key,
            session.status,
        )


class WatchdogService:
    """Manages local agent sessions, anti-spam alerts, stalled detection, and WS broadcasts."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        user_id: uuid.UUID | None = None,
        ws_manager: WatchdogWsManager | None = None,
        cooldown_seconds: int = DEFAULT_COOLDOWN_SECONDS,
    ) -> None:
        self._session = session
        self._user_id = user_id or get_settings().corbenix_default_user_id
        self._ws_manager = ws_manager or watchdog_ws_manager
        self._cooldown_seconds = cooldown_seconds

    async def get_state(self) -> WatchdogStateSchema:
        """Return active tracked sessions or honest Phase 2 standby status."""
        stmt = (
            select(WatcherSession)
            .where(WatcherSession.user_id == self._user_id)
            .order_by(WatcherSession.last_heartbeat_at.desc(), WatcherSession.id)
        )
        rows = list((await self._session.execute(stmt)).scalars())
        if not rows:
            return WatchdogStateSchema(mode="phase2_standby", sessions=[])

        return WatchdogStateSchema(
            mode="active",
            sessions=[_to_schema(row) for row in rows],
        )

    async def record_event(
        self,
        payload: WatchdogEventInput,
        *,
        now: datetime | None = None,
        broadcast: bool = True,
    ) -> WatchdogEventResponse:
        """Upsert a session heartbeat/event, run dedup notification check, and push over WS."""
        current_time = _ensure_utc(now or datetime.now(UTC))
        normalized_summary = _normalize_event_summary(
            payload.summary, is_long_command=payload.is_long_command
        )

        stmt = (
            select(WatcherSession)
            .where(
                WatcherSession.user_id == self._user_id,
                WatcherSession.session_key == payload.session_key,
            )
            .limit(1)
        )
        row = (await self._session.execute(stmt)).scalar_one_or_none()

        if row is None:
            prev_notified_status: str | None = None
            prev_notified_at: datetime | None = None
            row = WatcherSession(
                user_id=self._user_id,
                tool_name=payload.tool_name,
                session_key=payload.session_key,
                project_name=payload.project_name,
                status=payload.status,
                summary=normalized_summary,
                last_heartbeat_at=current_time,
            )
            self._session.add(row)
        else:
            prev_notified_status = row.last_notified_status
            prev_notified_at = row.last_notified_at
            row.tool_name = payload.tool_name
            if payload.project_name is not None:
                row.project_name = payload.project_name
            row.status = payload.status
            if normalized_summary is not None:
                row.summary = normalized_summary
            row.last_heartbeat_at = current_time

        notified = should_notify(
            prev_notified_status,
            payload.status,
            prev_notified_at,
            current_time,
            cooldown_seconds=self._cooldown_seconds,
        )
        alert_text: str | None = None
        if notified:
            row.last_notified_status = payload.status
            row.last_notified_at = current_time
            alert_text = format_alert_text(
                row.tool_name, row.project_name, payload.status, row.summary
            )

        await self._session.commit()
        await self._session.refresh(row)

        schema = _to_schema(row)
        if notified and alert_text is not None:
            await _dispatch_notifier(schema, alert_text)
        if broadcast:
            await self._ws_manager.broadcast_session_update(self._user_id, schema)

        return WatchdogEventResponse(
            session=schema,
            notified=notified,
            alert_text=alert_text,
        )

    async def delete_session(
        self,
        session_key: str,
        *,
        broadcast: bool = True,
    ) -> WatchdogDeleteResponse:
        """Dismiss/delete an existing watcher session and push WS removal."""
        stmt = (
            select(WatcherSession)
            .where(
                WatcherSession.user_id == self._user_id,
                WatcherSession.session_key == session_key,
            )
            .limit(1)
        )
        row = (await self._session.execute(stmt)).scalar_one_or_none()
        if row is None:
            raise SessionNotFoundError(f"Watcher session '{session_key}' not found.")

        await self._session.delete(row)
        await self._session.commit()

        if broadcast:
            await self._ws_manager.broadcast_session_removed(self._user_id, session_key)

        return WatchdogDeleteResponse(deleted=True, session_key=session_key)

    async def sweep_stalled_sessions(
        self,
        *,
        now: datetime | None = None,
        default_stalled_seconds: int = DEFAULT_STALLED_SECONDS,
        long_stalled_seconds: int = LONG_COMMAND_STALLED_SECONDS,
        all_users: bool = False,
        broadcast: bool = True,
    ) -> list[WatchdogEventResponse]:
        """Mark idle `running` sessions as `stalled`, respecting 20m window on long builds."""
        current_time = _ensure_utc(now or datetime.now(UTC))
        stmt = select(WatcherSession).where(WatcherSession.status == "running")
        if not all_users:
            stmt = stmt.where(WatcherSession.user_id == self._user_id)

        running_rows = list((await self._session.execute(stmt)).scalars())
        if not running_rows:
            return []

        transitions: list[tuple[WatcherSession, bool, str | None]] = []
        for row in running_rows:
            idle_seconds = (current_time - _ensure_utc(row.last_heartbeat_at)).total_seconds()
            threshold = (
                long_stalled_seconds
                if is_long_running_summary(row.summary)
                else default_stalled_seconds
            )
            if idle_seconds < threshold:
                continue

            prev_status = row.last_notified_status
            prev_at = row.last_notified_at
            row.status = "stalled"
            notified = should_notify(
                prev_status,
                "stalled",
                prev_at,
                current_time,
                cooldown_seconds=self._cooldown_seconds,
            )
            alert_text: str | None = None
            if notified:
                row.last_notified_status = "stalled"
                row.last_notified_at = current_time
                alert_text = format_alert_text(
                    row.tool_name, row.project_name, "stalled", row.summary
                )
            transitions.append((row, notified, alert_text))

        if not transitions:
            return []

        await self._session.commit()

        results: list[WatchdogEventResponse] = []
        for row, notified, alert_text in transitions:
            await self._session.refresh(row)
            schema = _to_schema(row)
            if notified and alert_text is not None:
                await _dispatch_notifier(schema, alert_text)
            if broadcast:
                await self._ws_manager.broadcast_session_update(row.user_id, schema)
            results.append(
                WatchdogEventResponse(
                    session=schema,
                    notified=notified,
                    alert_text=alert_text,
                )
            )
        return results
