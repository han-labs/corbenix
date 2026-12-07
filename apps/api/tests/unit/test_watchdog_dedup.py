"""Unit tests for Watchdog anti-spam dedup, smart stalled hints, notifier, and WS manager."""

from datetime import UTC, datetime, timedelta
import uuid

import pytest
from pydantic import ValidationError

from app.modules.watchdog.schemas import WatcherSessionSchema, WatchdogEventInput
from app.modules.watchdog.service import (
    _dispatch_notifier,
    format_alert_text,
    get_watchdog_notifier,
    is_long_running_summary,
    set_watchdog_notifier,
    should_notify,
)
from app.modules.watchdog.ws_manager import WatchdogWsManager


def test_should_notify_dedup_and_cooldown_rules() -> None:
    """BR-03/F2.1: suppress `running`, suppress duplicate terminal alerts, cooldown error/stalled."""
    base = datetime(2026, 12, 6, 8, 0, tzinfo=UTC)

    # `running` never notifies
    assert should_notify(None, "running", None, base) is False
    assert should_notify("error", "running", base, base + timedelta(minutes=10)) is False

    # First transition to alertable states notifies
    assert should_notify(None, "waiting_approval", None, base) is True
    assert should_notify(None, "done", None, base) is True
    assert should_notify(None, "error", None, base) is True
    assert should_notify(None, "stalled", None, base) is True

    # Repeated `done` or `waiting_approval` stays deduplicated even past cooldown
    assert (
        should_notify("done", "done", base, base + timedelta(seconds=600), cooldown_seconds=300)
        is False
    )
    assert (
        should_notify(
            "waiting_approval",
            "waiting_approval",
            base,
            base + timedelta(hours=2),
            cooldown_seconds=300,
        )
        is False
    )

    # Repeated `error` or `stalled` suppressed inside cooldown, allowed after cooldown
    assert (
        should_notify("error", "error", base, base + timedelta(seconds=299), cooldown_seconds=300)
        is False
    )
    assert (
        should_notify("error", "error", base, base + timedelta(seconds=300), cooldown_seconds=300)
        is True
    )
    assert (
        should_notify(
            "stalled", "stalled", base, base + timedelta(seconds=120), cooldown_seconds=300
        )
        is False
    )
    assert (
        should_notify(
            "stalled", "stalled", base, base + timedelta(seconds=301), cooldown_seconds=300
        )
        is True
    )

    # New distinct state always notifies immediately
    assert should_notify("waiting_approval", "done", base, base + timedelta(seconds=5)) is True
    assert should_notify("stalled", "error", base, base + timedelta(seconds=5)) is True


def test_long_running_command_hint_detection_and_formatting() -> None:
    """Verify false-positive guard keywords and clean Vietnamese alert formatting."""
    assert is_long_running_summary("[long_command] Compiling workspace") is True
    assert is_long_running_summary("Running pytest tests/integration") is True
    assert is_long_running_summary("docker build -t corbenix-web .") is True
    assert is_long_running_summary("Executing npm run build") is True
    assert is_long_running_summary("Cargo build --release") is True
    assert is_long_running_summary("gradle assembleDebug") is True

    assert is_long_running_summary("Editing README.md") is False
    assert is_long_running_summary(None) is False

    alert = format_alert_text(
        "codex",
        "corbenix",
        "waiting_approval",
        "[long_command] Chạy migrate database",
    )
    assert "[long_command]" not in alert
    assert "🤖 Trạm Agent" in alert
    assert "Công cụ: Codex" in alert
    assert "corbenix" in alert
    assert "Chờ duyệt".lower() in alert.lower()


def test_watchdog_event_input_validation() -> None:
    """Reject blank required identifiers and invalid statuses."""
    with pytest.raises(ValidationError):
        WatchdogEventInput(tool_name="   ", session_key="s-1", status="running")
    with pytest.raises(ValidationError):
        WatchdogEventInput(tool_name="codex", session_key=" ", status="running")
    with pytest.raises(ValidationError):
        WatchdogEventInput(tool_name="codex", session_key="s-1", status="unknown")  # type: ignore[arg-type]


async def test_notifier_callback_fail_safe() -> None:
    """Broken notifier callback must be caught safely without breaking HTTP 200 ingestion."""
    received: list[str] = []

    async def broken_notifier(session: WatcherSessionSchema, text: str) -> None:
        received.append(f"{session.session_key}:{text}")
        raise RuntimeError("Telegram down")

    sample = WatcherSessionSchema(
        id=uuid.uuid4(),
        tool_name="codex",
        session_key="sess-fail-safe",
        project_name="corbenix",
        status="error",
        summary="Build failed",
        last_heartbeat_at=datetime.now(UTC),
    )

    prev = get_watchdog_notifier()
    try:
        set_watchdog_notifier(broken_notifier)
        await _dispatch_notifier(sample, "Alert body")
        assert received == ["sess-fail-safe:Alert body"]
    finally:
        set_watchdog_notifier(prev)


async def test_ws_manager_user_scoping_and_stale_socket_pruning() -> None:
    """WatchdogWsManager broadcasts only to matching user_id and prunes dead sockets."""

    class FakeWebSocket:
        def __init__(self, *, fail: bool = False) -> None:
            self.accepted = False
            self.fail = fail
            self.sent: list[dict[str, object]] = []

        async def accept(self) -> None:
            self.accepted = True

        async def send_json(self, data: dict[str, object]) -> None:
            if self.fail:
                raise ConnectionResetError("closed")
            self.sent.append(data)

    user_a = uuid.uuid4()
    user_b = uuid.uuid4()
    ws_ok = FakeWebSocket()
    ws_dead = FakeWebSocket(fail=True)
    ws_other = FakeWebSocket()

    mgr = WatchdogWsManager()
    await mgr.connect(ws_ok, user_a)  # type: ignore[arg-type]
    await mgr.connect(ws_dead, user_a)  # type: ignore[arg-type]
    await mgr.connect(ws_other, user_b)  # type: ignore[arg-type]

    assert mgr.active_count(user_a) == 2
    assert mgr.active_count(user_b) == 1

    await mgr.broadcast_session_removed(user_a, "sess-1")
    assert len(ws_ok.sent) == 1
    assert ws_ok.sent[0] == {"type": "session_removed", "session_key": "sess-1"}
    assert ws_other.sent == []
    # Dead socket pruned cleanly
    assert mgr.active_count(user_a) == 1
