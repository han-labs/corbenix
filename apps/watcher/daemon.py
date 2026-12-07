"""Lightweight stdlib-only Windows Watchdog background daemon (< 30 MB RSS)."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import sys
import time
from typing import Any, Callable

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from watcher._common import (  # noqa: E402
    DEFAULT_API_URL,
    DEFAULT_API_URL_ENV,
    DEFAULT_TOKEN_ENV,
    atomic_write_json,
    get_process_rss_bytes,
    is_long_command_text,
    is_pid_alive,
    post_watchdog_event,
    read_json_safe,
    resolve_state_dir,
    setup_rotating_logger,
)

DEFAULT_POLL_INTERVAL_SECONDS = 15.0
SLEEP_WAKE_GRACE_JUMP_SECONDS = 45.0
DEFAULT_STALLED_SECONDS = 480.0
LONG_COMMAND_STALLED_SECONDS = 1200.0
DEFAULT_ALERT_COOLDOWN_SECONDS = 300.0
MAX_WATCHER_RSS_BYTES = 30 * 1024 * 1024


def detect_sleep_wake_jump(
    prev_monotonic: float,
    curr_monotonic: float,
    prev_wall: float,
    curr_wall: float,
    interval_seconds: float,
) -> float | None:
    """Detect OS sleep/hibernate clock jumps cleanly across both S3 and Modern Standby.

    Returns jumped seconds if OS sleep/wake occurred, else None.
    """
    mono_delta = max(0.0, curr_monotonic - prev_monotonic)
    wall_delta = curr_wall - prev_wall
    threshold = max(0.0, interval_seconds) + SLEEP_WAKE_GRACE_JUMP_SECONDS
    if wall_delta > threshold or (wall_delta - mono_delta) > SLEEP_WAKE_GRACE_JUMP_SECONDS:
        return max(wall_delta, wall_delta - mono_delta)
    return None


def _should_send_daemon_alert(
    state: dict[str, Any],
    target_status: str,
    now_wall: float,
    cooldown_seconds: float = DEFAULT_ALERT_COOLDOWN_SECONDS,
) -> bool:
    last_status = state.get("last_reported_status")
    last_epoch = state.get("last_reported_epoch")
    if last_status != target_status:
        return True
    if not isinstance(last_epoch, (int, float)):
        return True
    return (now_wall - float(last_epoch)) >= cooldown_seconds


def sweep_local_sessions_once(
    *,
    state_dir: Path,
    api_url: str,
    api_token: str,
    now_wall: float | None = None,
    sleep_wake_reset: bool = False,
    stalled_seconds: float = DEFAULT_STALLED_SECONDS,
    long_stalled_seconds: float = LONG_COMMAND_STALLED_SECONDS,
    cooldown_seconds: float = DEFAULT_ALERT_COOLDOWN_SECONDS,
    pid_alive_fn: Callable[[int | None], bool] = is_pid_alive,
    post_fn: Callable[..., tuple[bool, dict[str, Any] | None, str | None]] = post_watchdog_event,
    logger: logging.Logger | None = None,
) -> list[dict[str, Any]]:
    """Scan local session files once: reset timers on wake, catch dead PIDs & stalled builds."""
    current_wall = float(now_wall if now_wall is not None else time.time())
    state_dir.mkdir(parents=True, exist_ok=True)
    events_sent: list[dict[str, Any]] = []

    for file_path in sorted(state_dir.glob("*.json")):
        if file_path.name.startswith("."):
            continue
        state = read_json_safe(file_path)
        if not state:
            continue

        status = str(state.get("status") or "running")
        if status != "running":
            continue

        if sleep_wake_reset:
            state["last_heartbeat_epoch"] = current_wall
            state["last_heartbeat_at"] = datetime.fromtimestamp(
                current_wall, tz=timezone.utc
            ).isoformat()
            atomic_write_json(file_path, state)
            continue

        pid_val = state.get("pid")
        pid = int(pid_val) if isinstance(pid_val, int) else None
        if pid is not None and not pid_alive_fn(pid):
            target_status = "error"
            reason = f"Tiến trình cục bộ (PID {pid}) đã dừng đột ngột trước khi hoàn tất."
        else:
            last_hb = state.get("last_heartbeat_epoch")
            if not isinstance(last_hb, (int, float)):
                continue
            idle = current_wall - float(last_hb)
            summary_str = state.get("summary") if isinstance(state.get("summary"), str) else None
            is_long = bool(state.get("is_long_command")) or is_long_command_text(summary_str)
            threshold = long_stalled_seconds if is_long else stalled_seconds
            if idle < threshold:
                continue
            target_status = "stalled"
            idle_mins = max(1, int(idle // 60))
            reason = f"{summary_str} (im lặng {idle_mins} phút)" if summary_str else f"Không có phản hồi trong {idle_mins} phút"

        if not _should_send_daemon_alert(state, target_status, current_wall, cooldown_seconds):
            continue

        payload: dict[str, Any] = {
            "tool_name": str(state.get("tool_name") or "codex"),
            "session_key": str(state.get("session_key") or file_path.stem),
            "project_name": state.get("project_name"),
            "status": target_status,
            "summary": str(reason)[:1000],
            "is_long_command": bool(state.get("is_long_command", False)),
        }
        ok, _resp, _err = post_fn(
            payload,
            api_url=api_url,
            api_token=api_token,
            timeout_seconds=5.0,
            max_retries=2,
            logger=logger,
        )
        if ok:
            state["status"] = target_status
            state["summary"] = payload["summary"]
            state["last_reported_status"] = target_status
            state["last_reported_epoch"] = current_wall
            atomic_write_json(file_path, state)
            events_sent.append(payload)

    return events_sent


def build_health_report() -> dict[str, Any]:
    """Return compact JSON health & RSS memory telemetry (< 30 MB budget)."""
    rss_bytes = get_process_rss_bytes()
    return {
        "ok": rss_bytes < MAX_WATCHER_RSS_BYTES,
        "rss_bytes": rss_bytes,
        "rss_mb": round(rss_bytes / (1024 * 1024), 2),
        "budget_mb": round(MAX_WATCHER_RSS_BYTES / (1024 * 1024), 2),
        "pid": os.getpid(),
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Corbenix lightweight stdlib-only Watchdog daemon."
    )
    parser.add_argument("--interval", type=float, default=DEFAULT_POLL_INTERVAL_SECONDS, help="Poll interval in seconds (default 15)")
    parser.add_argument("--stalled-seconds", type=float, default=DEFAULT_STALLED_SECONDS, help="Normal stall window in seconds (default 480)")
    parser.add_argument("--long-stalled-seconds", type=float, default=LONG_COMMAND_STALLED_SECONDS, help="Long build/test stall window in seconds (default 1200)")
    parser.add_argument("--api-url", help=f"Corbenix API URL (default env {DEFAULT_API_URL_ENV} or {DEFAULT_API_URL})")
    parser.add_argument("--token", help=f"Bearer token override (default env {DEFAULT_TOKEN_ENV})")
    parser.add_argument("--once", action="store_true", help="Run one local scan tick and exit 0")
    parser.add_argument("--health-check", action="store_true", help="Print RSS MB telemetry JSON and exit cleanly")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.health_check:
        report = build_health_report()
        print(json.dumps(report, ensure_ascii=False))
        return 0 if report["ok"] else 1

    logger = setup_rotating_logger("corbenix.watcher.daemon")
    state_dir = resolve_state_dir()
    api_url = (
        args.api_url
        or os.environ.get(DEFAULT_API_URL_ENV, "").strip()
        or DEFAULT_API_URL
    )
    api_token = args.token or os.environ.get(DEFAULT_TOKEN_ENV, "").strip()
    interval = max(1.0, float(args.interval))

    if args.once:
        sweep_local_sessions_once(
            state_dir=state_dir,
            api_url=api_url,
            api_token=api_token,
            stalled_seconds=args.stalled_seconds,
            long_stalled_seconds=args.long_stalled_seconds,
            logger=logger,
        )
        return 0

    health = build_health_report()
    logger.info(
        "Corbenix Watchdog daemon started (pid=%s, rss=%.2f MB, interval=%.1fs)",
        health["pid"],
        health["rss_mb"],
        interval,
    )

    prev_mono = time.monotonic()
    prev_wall = time.time()
    try:
        while True:
            time.sleep(interval)
            curr_mono = time.monotonic()
            curr_wall = time.time()
            jumped = detect_sleep_wake_jump(prev_mono, curr_mono, prev_wall, curr_wall, interval)
            if jumped is not None:
                logger.info(
                    "Detected sleep/wake clock jump (+%.1fs); resetting active session grace timers.",
                    jumped,
                )
            sweep_local_sessions_once(
                state_dir=state_dir,
                api_url=api_url,
                api_token=api_token,
                now_wall=curr_wall,
                sleep_wake_reset=jumped is not None,
                stalled_seconds=args.stalled_seconds,
                long_stalled_seconds=args.long_stalled_seconds,
                logger=logger,
            )
            prev_mono = curr_mono
            prev_wall = curr_wall
    except KeyboardInterrupt:
        logger.info("Corbenix Watchdog daemon stopped by signal.")
        return 0


if __name__ == "__main__":
    sys.exit(main())
