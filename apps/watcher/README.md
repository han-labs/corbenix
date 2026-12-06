# Corbenix Windows Watchdog (`apps/watcher`)

Lightweight **stdlib-only** Python adapter & background daemon (`< 30 MB` RSS, zero `pip install` needed) monitoring local coding agent sessions (`Codex`, `Antigravity`) and forwarding events to `Corbenix API` (`POST /api/v1/watchdog/events`).

- **Observe-only (`BR-03`):** Never auto-approves or executes local shell commands.
- **Anti-spam & Smart Sleep/Wake:** Handles long build/test sessions (`20 min` threshold), suppresses false `stalled` alerts across Windows sleep/hibernate clock jumps, and rotates logs at `%LOCALAPPDATA%\Corbenix\logs\watcher.log` (`2 MB × 3`).

## Quick Setup (Windows 10/11)

1. Set your API token once in Windows User environment scope:

```powershell
[Environment]::SetEnvironmentVariable("CORBENIX_API_TOKEN", "change-me-local-dev-token", "User")
```

2. Install the non-Admin Task Scheduler service (`CorbenixWatcherDaemon`):

```powershell
powershell -ExecutionPolicy Bypass -File .\apps\watcher\install_windows.ps1
```

To uninstall later:

```powershell
powershell -ExecutionPolicy Bypass -File .\apps\watcher\install_windows.ps1 -Uninstall
```

## Health & Memory Check

```powershell
python apps/watcher/daemon.py --health-check
```

Expect `{"ok": true, "rss_mb": ..., "budget_mb": 30.0, ...}`.

## IDE Hook Integration (`hook_bridge.py`)

`hook_bridge.py` accepts JSON on `stdin` and/or CLI flags, saves heartbeat state to `%LOCALAPPDATA%\Corbenix\sessions\<session>.json`, and fails open (exit `0`) if Corbenix API is offline unless `--strict` is specified.

### CLI example
```powershell
python apps/watcher/hook_bridge.py --tool codex --session my-sess --project corbenix --status running --summary "Running pytest" --long-command
```

### Codex / Antigravity JSON hook stdin example
```json
{
  "tool": "antigravity",
  "session_id": "conv-123",
  "cwd": "C:\\Users\\huynh\\Study\\Ideas Project\\corbenix",
  "event": "waiting_for_approval",
  "message": "Awaiting confirmation to run alembic upgrade"
}
```
Pipe via:
```powershell
type hook_event.json | python C:\path\to\corbenix\apps\watcher\hook_bridge.py
```

## Verification Tests

```powershell
python -m pytest apps/watcher/tests/test_watcher.py -v
```
