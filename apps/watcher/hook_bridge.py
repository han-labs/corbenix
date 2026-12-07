"""Stdlib-only hook bridge normalizing IDE coding-agent hook payloads to Corbenix Watchdog."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import sys
from typing import Any, Callable, TextIO

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from watcher._common import (  # noqa: E402
    DEFAULT_API_URL,
    DEFAULT_API_URL_ENV,
    DEFAULT_TOKEN_ENV,
    atomic_write_json,
    is_long_command_text,
    post_watchdog_event,
    resolve_state_dir,
    session_state_path,
    setup_rotating_logger,
)

STATUS_ALIASES: dict[str, str] = {
    "running": "running",
    "start": "running",
    "started": "running",
    "progress": "running",
    "heartbeat": "running",
    "tool_call": "running",
    "working": "running",
    "waiting_approval": "waiting_approval",
    "waiting": "waiting_approval",
    "approval_requested": "waiting_approval",
    "waiting_for_approval": "waiting_approval",
    "needs_approval": "waiting_approval",
    "done": "done",
    "completed": "done",
    "complete": "done",
    "finished": "done",
    "task_complete": "done",
    "stop": "done",
    "success": "done",
    "error": "error",
    "failed": "error",
    "failure": "error",
    "crash": "error",
    "stalled": "stalled",
    "timeout": "stalled",
}


def normalize_status(raw_status: object) -> str:
    """Map Codex/Antigravity/IDE hook status strings into Contract v2.0 status values."""
    if not isinstance(raw_status, str):
        return "running"
    key = raw_status.strip().lower().replace("-", "_").replace(" ", "_")
    return STATUS_ALIASES.get(key, "running")


def _first_str(data: dict[str, Any], keys: tuple[str, ...]) -> str | None:
    for key in keys:
        val = data.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _derive_project_name(raw: dict[str, Any], cli_project: str | None) -> str | None:
    if cli_project and cli_project.strip():
        return cli_project.strip()[:255]
    explicit = _first_str(raw, ("project_name", "project", "repo"))
    if explicit:
        return explicit[:255]
    cwd = _first_str(raw, ("cwd", "workspace", "workdir"))
    if cwd:
        # Handle Windows paths received on Linux hosts (CI/WSL) and POSIX paths on Windows.
        path_obj: PurePosixPath | PureWindowsPath = (
            PureWindowsPath(cwd)
            if ("\\" in cwd or PureWindowsPath(cwd).drive)
            else PurePosixPath(cwd)
        )
        base = path_obj.name.strip()
        if base:
            return base[:255]
    return None


def normalize_hook_payload(
    raw_json: dict[str, Any],
    args: argparse.Namespace | None = None,
) -> tuple[dict[str, Any], int | None]:
    """Build WatchdogEventInput payload and optional tracked PID from hook JSON + CLI args."""
    tool = (args.tool if args and args.tool else None) or _first_str(
        raw_json, ("tool_name", "tool", "agent", "source")
    ) or "codex"
    tool_name = tool[:64]

    project_name = _derive_project_name(
        raw_json, args.project if args else None
    )

    session_key = (
        (args.session if args and args.session else None)
        or _first_str(raw_json, ("session_key", "session_id", "conversation_id", "thread_id"))
        or (f"{tool_name}-{project_name}" if project_name else f"{tool_name}-default")
    )[:128]

    raw_status = (
        (args.status if args and args.status else None)
        or _first_str(raw_json, ("status", "event", "hook_event_name", "state"))
        or "running"
    )
    status = normalize_status(raw_status)

    command_text = _first_str(raw_json, ("command", "cmd"))
    raw_summary = (args.summary if args and args.summary else None) or _first_str(
        raw_json, ("summary", "message", "reason", "detail")
    )
    if not raw_summary and command_text:
        raw_summary = f"Running {command_text}"

    cli_long = bool(args and args.long_command)
    json_long = bool(raw_json.get("is_long_command"))
    is_long = cli_long or json_long or is_long_command_text(raw_summary) or is_long_command_text(command_text)

    if is_long and raw_summary and not is_long_command_text(raw_summary):
        raw_summary = f"[long_command] {raw_summary}"
    elif is_long and not raw_summary:
        raw_summary = "[long_command]"

    if raw_summary is not None:
        raw_summary = raw_summary[:1000]

    raw_pid = args.pid if args and args.pid is not None else raw_json.get("pid")
    pid: int | None = None
    if isinstance(raw_pid, int) and raw_pid > 0:
        pid = raw_pid
    elif isinstance(raw_pid, str) and raw_pid.strip().isdigit():
        pid = int(raw_pid.strip())

    payload: dict[str, Any] = {
        "tool_name": tool_name,
        "session_key": session_key,
        "project_name": project_name,
        "status": status,
        "summary": raw_summary,
        "is_long_command": is_long,
    }
    return payload, pid


def read_stdin_json(stream: TextIO) -> dict[str, Any]:
    """Read optional JSON dictionary from stdin without blocking interactive invocations."""
    if stream is None or getattr(stream, "isatty", lambda: False)():
        return {}
    raw = stream.read()
    if not raw or not raw.strip():
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except ValueError:
        return {"message": raw.strip()[:500]}


def write_local_session_state(
    payload: dict[str, Any],
    *,
    pid: int | None,
    reported_ok: bool,
    state_dir: Path | None = None,
    now_epoch: float | None = None,
) -> Path:
    """Persist local session heartbeat file used by daemon.py for stall/PID monitoring."""
    import time

    epoch = float(now_epoch if now_epoch is not None else time.time())
    iso_now = datetime.fromtimestamp(epoch, tz=timezone.utc).isoformat()
    target = session_state_path(payload["session_key"], state_dir=state_dir)

    state_doc: dict[str, Any] = {
        "tool_name": payload["tool_name"],
        "session_key": payload["session_key"],
        "project_name": payload.get("project_name"),
        "status": payload["status"],
        "summary": payload.get("summary"),
        "is_long_command": bool(payload.get("is_long_command", False)),
        "pid": pid,
        "last_heartbeat_epoch": epoch,
        "last_heartbeat_at": iso_now,
        "last_reported_status": payload["status"] if reported_ok else None,
        "last_reported_epoch": epoch if reported_ok else None,
    }
    atomic_write_json(target, state_doc)
    return target


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Corbenix Watchdog hook bridge (stdlib-only Windows/IDE adapter)."
    )
    parser.add_argument("--tool", help="Agent tool name (e.g. codex, antigravity)")
    parser.add_argument("--session", help="Unique session identifier")
    parser.add_argument("--project", help="Project/workspace name")
    parser.add_argument("--status", help="Event status or IDE hook event name")
    parser.add_argument("--summary", help="Brief human summary")
    parser.add_argument("--long-command", action="store_true", help="Flag long build/test command (20m window)")
    parser.add_argument("--pid", type=int, help="Optional tracked agent PID")
    parser.add_argument("--api-url", help=f"Corbenix API URL (default env {DEFAULT_API_URL_ENV} or {DEFAULT_API_URL})")
    parser.add_argument("--token", help=f"Bearer token override (default env {DEFAULT_TOKEN_ENV})")
    parser.add_argument("--strict", action="store_true", help="Exit non-zero if remote POST fails")
    return parser


def run_hook_bridge(
    argv: list[str] | None = None,
    *,
    stdin: TextIO | None = None,
    post_fn: Callable[..., tuple[bool, dict[str, Any] | None, str | None]] = post_watchdog_event,
) -> int:
    """Parse CLI + stdin hook data, update local state, post to API, and return exit code."""
    parser = build_parser()
    args = parser.parse_args(argv)
    logger = setup_rotating_logger("corbenix.watcher.hook")

    raw_json = read_stdin_json(stdin if stdin is not None else sys.stdin)
    payload, pid = normalize_hook_payload(raw_json, args)

    api_url = (
        args.api_url
        or os.environ.get(DEFAULT_API_URL_ENV, "").strip()
        or DEFAULT_API_URL
    )
    api_token = (
        args.token
        or os.environ.get(DEFAULT_TOKEN_ENV, "").strip()
    )

    state_dir = resolve_state_dir()
    ok, _resp, err = post_fn(
        payload,
        api_url=api_url,
        api_token=api_token,
        timeout_seconds=5.0,
        max_retries=2,
        logger=logger,
    )
    write_local_session_state(payload, pid=pid, reported_ok=ok, state_dir=state_dir)

    if ok:
        logger.info(
            "Recorded session %s (%s) -> %s",
            payload["session_key"],
            payload["tool_name"],
            payload["status"],
        )
        return 0

    logger.warning(
        "Watchdog API offline or rejected for %s (%s): %s",
        payload["session_key"],
        payload["status"],
        err,
    )
    return 1 if args.strict else 0


def main() -> None:
    sys.exit(run_hook_bridge())


if __name__ == "__main__":
    main()
