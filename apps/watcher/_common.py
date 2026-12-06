"""Shared stdlib-only utilities for Corbenix Watchdog hook bridge and daemon."""

from __future__ import annotations

import ctypes
import ctypes.wintypes
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import re
import sys
import time
from typing import Any, Callable
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_API_URL = "http://localhost:8000"
DEFAULT_TOKEN_ENV = "CORBENIX_API_TOKEN"
DEFAULT_API_URL_ENV = "CORBENIX_API_URL"
STATE_DIR_ENV = "CORBENIX_WATCHER_STATE_DIR"
LOG_DIR_ENV = "CORBENIX_WATCHER_LOG_DIR"

LONG_COMMAND_HINTS: tuple[str, ...] = (
    "[long_command]",
    "pytest",
    "docker build",
    "npm run build",
    "cargo build",
    "gradle",
    "compiling",
)


def _corbenix_base_dir() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
    if local_app_data:
        return Path(local_app_data) / "Corbenix"
    return Path.home() / ".local" / "share" / "corbenix"


def resolve_state_dir() -> Path:
    """Resolve and ensure the session state directory (`%LOCALAPPDATA%\\Corbenix\\sessions`)."""
    override = os.environ.get(STATE_DIR_ENV, "").strip()
    path = Path(override) if override else _corbenix_base_dir() / "sessions"
    path.mkdir(parents=True, exist_ok=True)
    return path


def resolve_log_dir() -> Path:
    """Resolve and ensure the log directory (`%LOCALAPPDATA%\\Corbenix\\logs`)."""
    override = os.environ.get(LOG_DIR_ENV, "").strip()
    path = Path(override) if override else _corbenix_base_dir() / "logs"
    path.mkdir(parents=True, exist_ok=True)
    return path


def setup_rotating_logger(name: str, log_file: Path | None = None) -> logging.Logger:
    """Configure a RotatingFileHandler (2 MB x 3 backups) cleanly when target changes."""
    target = log_file or (resolve_log_dir() / "watcher.log")
    target.parent.mkdir(parents=True, exist_ok=True)
    resolved_target = target.resolve()

    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)
    logger.propagate = False

    has_target_handler = False
    for h in list(logger.handlers):
        if isinstance(h, RotatingFileHandler):
            if Path(h.baseFilename).resolve() == resolved_target:
                has_target_handler = True
            else:
                logger.removeHandler(h)
                h.close()

    if not has_target_handler:
        handler = RotatingFileHandler(
            resolved_target,
            maxBytes=2 * 1024 * 1024,
            backupCount=3,
            encoding="utf-8",
        )
        handler.setFormatter(
            logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
        )
        logger.addHandler(handler)
    return logger


def close_logger_handlers(name: str) -> None:
    """Close and detach all logging handlers (useful on Windows before temp dir cleanup)."""
    logger = logging.getLogger(name)
    for h in list(logger.handlers):
        logger.removeHandler(h)
        h.close()


def sanitize_session_key(session_key: str) -> str:
    """Normalize arbitrary session keys into traversal-safe filenames."""
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", session_key.strip())
    cleaned = re.sub(r"\.{2,}", "_", cleaned).strip("._")
    return cleaned[:120] or "default-session"


def session_state_path(session_key: str, state_dir: Path | None = None) -> Path:
    """Return full JSON file path for a tracked session inside state_dir."""
    directory = state_dir or resolve_state_dir()
    directory.mkdir(parents=True, exist_ok=True)
    return directory / f"{sanitize_session_key(session_key)}.json"


def atomic_write_json(path: Path, data: dict[str, Any]) -> None:
    """Atomically write JSON to disk using a unique sibling temp file and os.replace."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp_path, path)


def read_json_safe(path: Path) -> dict[str, Any] | None:
    """Load JSON dictionary cleanly, returning None if missing or corrupt."""
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return raw if isinstance(raw, dict) else None
    except Exception:
        return None


def is_long_command_text(summary: str | None) -> bool:
    """Return True if text indicates an intentionally slow build/compile/test command."""
    if not summary:
        return False
    lowered = summary.lower()
    return any(hint in lowered for hint in LONG_COMMAND_HINTS)


def validate_api_url(api_url: str) -> str:
    """Validate HTTP/HTTPS endpoint base URL before attaching Bearer credentials."""
    parsed = urllib.parse.urlparse(api_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"Unsupported API URL: {api_url!r}")
    return api_url.strip().rstrip("/")


def post_watchdog_event(
    payload: dict[str, Any],
    *,
    api_url: str,
    api_token: str,
    timeout_seconds: float = 5.0,
    max_retries: int = 2,
    logger: logging.Logger | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> tuple[bool, dict[str, Any] | None, str | None]:
    """Send normalized event to POST /api/v1/watchdog/events with bounded retries."""
    if not api_token.strip():
        msg = "CORBENIX_API_TOKEN is empty; skipping remote Watchdog POST."
        if logger:
            logger.warning(msg)
        return False, None, msg

    base = validate_api_url(api_url)
    endpoint = f"{base}/api/v1/watchdog/events"
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": f"Bearer {api_token.strip()}",
    }

    last_error = "unknown error"
    attempts = max(1, 1 + max_retries)
    for attempt in range(attempts):
        req = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                parsed = json.loads(raw) if raw.strip() else {}
                return True, parsed if isinstance(parsed, dict) else {}, None
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
            last_error = f"HTTP {exc.code}: {detail}"
            if 400 <= exc.code < 500 and exc.code != 429:
                break
        except Exception as exc:
            last_error = f"{type(exc).__name__}: {exc}"

        if attempt + 1 < attempts:
            sleep_fn(0.25 * (attempt + 1))

    if logger:
        logger.warning("Failed sending Watchdog event (%s): %s", endpoint, last_error)
    return False, None, last_error


class _ProcessMemoryCounters(ctypes.Structure):
    _fields_ = [
        ("cb", ctypes.wintypes.DWORD),
        ("PageFaultCount", ctypes.wintypes.DWORD),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def get_process_rss_bytes() -> int:
    """Measure current process resident memory in bytes using OS stdlib/Win32 APIs."""
    if sys.platform == "win32":
        counters = _ProcessMemoryCounters()
        counters.cb = ctypes.sizeof(_ProcessMemoryCounters)
        kernel32 = ctypes.windll.kernel32
        kernel32.GetCurrentProcess.restype = ctypes.wintypes.HANDLE
        mem_info_fn = getattr(kernel32, "K32GetProcessMemoryInfo", None) or ctypes.windll.psapi.GetProcessMemoryInfo
        mem_info_fn.argtypes = [
            ctypes.wintypes.HANDLE,
            ctypes.POINTER(_ProcessMemoryCounters),
            ctypes.wintypes.DWORD,
        ]
        mem_info_fn.restype = ctypes.wintypes.BOOL
        handle = kernel32.GetCurrentProcess()
        if mem_info_fn(handle, ctypes.byref(counters), counters.cb):
            return int(counters.WorkingSetSize)
        raise OSError(f"GetProcessMemoryInfo failed (winerror={ctypes.GetLastError()})")

    statm = Path("/proc/self/statm")
    if statm.exists():
        parts = statm.read_text(encoding="utf-8").split()
        if len(parts) >= 2:
            page_size = os.sysconf("SC_PAGE_SIZE")
            return int(parts[1]) * page_size

    import resource

    usage = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return int(usage * (1 if sys.platform == "darwin" else 1024))


def is_pid_alive(pid: int | None) -> bool:
    """Check whether a local OS process PID is currently alive (stdlib/Win32 safe)."""
    if pid is None or pid <= 0:
        return True

    if sys.platform == "win32":
        process_query_limited = 0x1000
        still_active = 259
        error_access_denied = 5
        kernel32 = ctypes.windll.kernel32
        kernel32.OpenProcess.argtypes = [
            ctypes.wintypes.DWORD,
            ctypes.wintypes.BOOL,
            ctypes.wintypes.DWORD,
        ]
        kernel32.OpenProcess.restype = ctypes.wintypes.HANDLE
        kernel32.GetExitCodeProcess.argtypes = [
            ctypes.wintypes.HANDLE,
            ctypes.POINTER(ctypes.wintypes.DWORD),
        ]
        kernel32.GetExitCodeProcess.restype = ctypes.wintypes.BOOL
        kernel32.CloseHandle.argtypes = [ctypes.wintypes.HANDLE]
        kernel32.CloseHandle.restype = ctypes.wintypes.BOOL

        handle = kernel32.OpenProcess(process_query_limited, False, int(pid))
        if not handle:
            return kernel32.GetLastError() == error_access_denied
        try:
            exit_code = ctypes.wintypes.DWORD()
            if kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code)):
                return exit_code.value == still_active
            return True
        finally:
            kernel32.CloseHandle(handle)

    try:
        os.kill(int(pid), 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False
