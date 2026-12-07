"""Watchdog domain service: ingestion, anti-spam dedup, smart stalled sweep, and realtime pushes."""

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.modules.watchdog.models import WatchdogConfig, WatcherSession
from app.modules.watchdog.schemas import (
    WatchdogConfigSchema,
    WatchdogConfigUpdate,
    WatchdogDeleteResponse,
    WatchdogEventInput,
    WatchdogEventResponse,
    WatcherSessionSchema,
    WatchdogStateSchema,
    WatchdogTestAlertRequest,
    WatchdogTestAlertResponse,
)
from app.modules.watchdog.ws_manager import WatchdogWsManager, watchdog_ws_manager

logger = logging.getLogger(__name__)

WatchdogNotifier = Callable[[WatcherSessionSchema, str], Awaitable[bool | None]]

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


_STATUS_LABELS_VI: dict[str, str] = {
    "done": "Hoàn tất",
    "waiting_approval": "Chờ duyệt quyền",
    "error": "Gặp lỗi",
    "stalled": "Nghi tạm dừng",
}


def _display_tool_name(tool_name: str) -> str:
    cleaned = (tool_name or "").strip()
    low = cleaned.lower()
    if low == "codex":
        return "Codex"
    if low == "antigravity":
        return "Antigravity"
    return " ".join(part.capitalize() for part in cleaned.replace("_", "-").split("-") if part) or "Agent"


def format_alert_text(
    tool_name: str,
    project_name: str | None,
    status: str,
    summary: str | None,
) -> str:
    """Build a crisp mobile-friendly Vietnamese Watchdog alert tagged with `🤖 Trạm Agent`."""
    tool_label = _display_tool_name(tool_name)
    project_label = (project_name or "").strip() or "dự án cục bộ"
    status_label = _STATUS_LABELS_VI.get(status, f"Trạng thái {status}")
    clean_summary = (summary or "").replace("[long_command]", "").strip()
    if len(clean_summary) > 140:
        clean_summary = f"{clean_summary[:137].rstrip()}..."

    lines = [
        f"🤖 Trạm Agent · {status_label}",
        f"Công cụ: {tool_label} · {project_label}",
    ]
    if clean_summary:
        lines.append(clean_summary)
    return "\n".join(lines)


def is_alert_allowed_by_config(
    cfg: WatchdogConfigSchema, tool_name: str, status: str
) -> bool:
    """Return True iff user preferences permit Telegram alerting for `(tool_name, status)`."""
    if not cfg.telegram_alerts_enabled:
        return False
    low = (tool_name or "").strip().lower()
    if "codex" in low and not cfg.watch_codex:
        return False
    if "antigravity" in low and not cfg.watch_antigravity:
        return False
    status_map = {
        "done": cfg.notify_done,
        "waiting_approval": cfg.notify_waiting_approval,
        "error": cfg.notify_error,
        "stalled": cfg.notify_stalled,
    }
    return bool(status_map.get(status, False))


def _config_to_schema(row: WatchdogConfig | None) -> WatchdogConfigSchema:
    if row is None:
        return WatchdogConfigSchema()
    return WatchdogConfigSchema(
        telegram_alerts_enabled=row.telegram_alerts_enabled,
        watch_codex=row.watch_codex,
        watch_antigravity=row.watch_antigravity,
        notify_done=row.notify_done,
        notify_waiting_approval=row.notify_waiting_approval,
        notify_error=row.notify_error,
        notify_stalled=row.notify_stalled,
        stall_minutes=row.stall_minutes,
        long_command_stall_minutes=row.long_command_stall_minutes,
        cooldown_seconds=row.cooldown_seconds,
        updated_at=row.updated_at,
    )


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


async def _dispatch_notifier(session: WatcherSessionSchema, alert_text: str) -> bool:
    notifier = _watchdog_notifier
    if notifier is None:
        return False
    try:
        delivered = await notifier(session, alert_text)
        return delivered is not False
    except Exception:
        logger.exception(
            "Watchdog notifier callback failed for session %s (%s)",
            session.session_key,
            session.status,
        )
        return False


class WatchdogService:
    """Manages local agent sessions, preferences, anti-spam alerts, stalled detection, and WS pushes."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        user_id: uuid.UUID | None = None,
        ws_manager: WatchdogWsManager | None = None,
        cooldown_seconds: int | None = None,
    ) -> None:
        self._session = session
        self._user_id = user_id or get_settings().corbenix_default_user_id
        self._ws_manager = ws_manager or watchdog_ws_manager
        self._cooldown_override = cooldown_seconds

    async def _load_config_for_user(self, uid: uuid.UUID) -> WatchdogConfigSchema:
        row = (
            await self._session.execute(
                select(WatchdogConfig).where(WatchdogConfig.user_id == uid).limit(1)
            )
        ).scalar_one_or_none()
        return _config_to_schema(row)

    async def get_config(self) -> WatchdogConfigSchema:
        """Return persisted Watchdog preferences or defaults without mutating DB."""
        return await self._load_config_for_user(self._user_id)

    async def update_config(self, payload: WatchdogConfigUpdate) -> WatchdogConfigSchema:
        """Upsert per-user Watchdog monitoring and Telegram alert preferences."""
        now = datetime.now(UTC)
        row = (
            await self._session.execute(
                select(WatchdogConfig).where(WatchdogConfig.user_id == self._user_id).limit(1)
            )
        ).scalar_one_or_none()
        if row is None:
            row = WatchdogConfig(user_id=self._user_id, updated_at=now)
            self._session.add(row)

        fields = payload.model_fields_set
        for field_name in (
            "telegram_alerts_enabled",
            "watch_codex",
            "watch_antigravity",
            "notify_done",
            "notify_waiting_approval",
            "notify_error",
            "notify_stalled",
            "stall_minutes",
            "long_command_stall_minutes",
            "cooldown_seconds",
        ):
            if field_name in fields:
                val = getattr(payload, field_name)
                if val is not None:
                    setattr(row, field_name, val)
        row.updated_at = now
        await self._session.commit()
        await self._session.refresh(row)
        return _config_to_schema(row)

    async def send_test_alert(
        self, payload: WatchdogTestAlertRequest
    ) -> WatchdogTestAlertResponse:
        """Format and attempt delivery of a sample `🤖 Trạm Agent` alert via Telegram notifier."""
        tool_label = _display_tool_name(payload.tool_name)
        preview_text = format_alert_text(
            payload.tool_name,
            "Corbenix",
            "waiting_approval",
            f"Thử nghiệm kết nối thông báo {tool_label}",
        )
        if _watchdog_notifier is None:
            return WatchdogTestAlertResponse(
                ok=True,
                delivered=False,
                message="Chưa bật kênh Telegram — đã tạo mẫu xem trước.",
                preview_text=preview_text,
            )

        sample = WatcherSessionSchema(
            id=uuid.uuid4(),
            tool_name=payload.tool_name,
            session_key=f"test-alert-{payload.tool_name}",
            project_name="Corbenix",
            status="waiting_approval",
            summary=f"Thử nghiệm kết nối thông báo {tool_label}",
            last_heartbeat_at=datetime.now(UTC),
        )
        delivered = await _dispatch_notifier(sample, preview_text)
        msg = (
            f"Đã gửi thử thông báo {tool_label} sang Telegram."
            if delivered
            else "Telegram đang tắt hoặc chưa ghép cặp chat_id."
        )
        return WatchdogTestAlertResponse(
            ok=True,
            delivered=delivered,
            message=msg,
            preview_text=preview_text,
        )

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

        cfg = await self.get_config()
        effective_cooldown = (
            self._cooldown_override if self._cooldown_override is not None else cfg.cooldown_seconds
        )
        notified = should_notify(
            prev_notified_status,
            payload.status,
            prev_notified_at,
            current_time,
            cooldown_seconds=effective_cooldown,
        ) and is_alert_allowed_by_config(cfg, row.tool_name, payload.status)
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
        default_stalled_seconds: int | None = None,
        long_stalled_seconds: int | None = None,
        all_users: bool = False,
        broadcast: bool = True,
    ) -> list[WatchdogEventResponse]:
        """Mark idle `running` sessions as `stalled`, respecting per-user DB config or overrides."""
        current_time = _ensure_utc(now or datetime.now(UTC))
        stmt = select(WatcherSession).where(WatcherSession.status == "running")
        if not all_users:
            stmt = stmt.where(WatcherSession.user_id == self._user_id)

        running_rows = list((await self._session.execute(stmt)).scalars())
        if not running_rows:
            return []

        cfg_cache: dict[uuid.UUID, WatchdogConfigSchema] = {}
        transitions: list[tuple[WatcherSession, bool, str | None]] = []
        for row in running_rows:
            if row.user_id not in cfg_cache:
                cfg_cache[row.user_id] = await self._load_config_for_user(row.user_id)
            cfg = cfg_cache[row.user_id]

            effective_default = (
                default_stalled_seconds
                if default_stalled_seconds is not None
                else max(60, cfg.stall_minutes * 60)
            )
            effective_long = (
                long_stalled_seconds
                if long_stalled_seconds is not None
                else max(60, cfg.long_command_stall_minutes * 60)
            )
            effective_cooldown = (
                self._cooldown_override
                if self._cooldown_override is not None
                else cfg.cooldown_seconds
            )

            idle_seconds = (current_time - _ensure_utc(row.last_heartbeat_at)).total_seconds()
            threshold = (
                effective_long
                if is_long_running_summary(row.summary)
                else effective_default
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
                cooldown_seconds=effective_cooldown,
            ) and is_alert_allowed_by_config(cfg, row.tool_name, "stalled")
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
