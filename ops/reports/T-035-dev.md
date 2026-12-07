# Development Report — T-035: Fix GitHub Actions CI Failure (`Run Windows Watchdog stdlib unit tests` on `ubuntu-latest`)

- **Task:** `T-035` (`rev-1`, `lease-035-1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- **Branch:** `feat/phase3-digest-rag-selfhost`
- **Status:** `REVIEW_READY`

---

## Root Cause Reproduction & Diagnosis

- **Reproduced on Linux (`python:3.12-slim` container, matching `.github/workflows/ci.yml`):**
  - Before fix (`task-2077`): `docker run --rm -v "${PWD}:/work" -w /work python:3.12-slim python -m unittest -v apps/watcher/tests/test_watcher.py` failed with exit code `1`:
    - `Ran 6 tests in 0.959s` -> `FAILED (failures=1)` on `test_normalizes_codex_and_antigravity_stdin_payloads`
    - `AssertionError: 'C:\\Users\\huynh\\Study\\Ideas Project\\corbenix' != 'corbenix'`
  - Reason: `hook_bridge._derive_project_name` called `Path(cwd).name.strip()`. On POSIX/Linux, `pathlib.Path` resolves to `PosixPath`, which does not treat `\` as a path separator, returning the entire Windows path string instead of the directory basename (`"corbenix"`).
- **Linux Compatibility Audit (`apps/watcher/_common.py`, `apps/watcher/daemon.py`, `apps/watcher/hook_bridge.py`):**
  - Audited all files in `apps/watcher/*.py`. `test_daemon_health_check_rss_under_30mb`, `test_watcher_runtime_uses_stdlib_imports_only`, `test_run_hook_bridge_writes_state_and_fails_open_when_offline`, `test_detect_sleep_wake_jump_handles_both_s3_and_modern_standby`, and `test_sweep_suppresses_stalled_on_sleep_wake_and_respects_long_command_window` all pass natively on Linux `python:3.12-slim` with `/proc/self/statm` RSS under the `30 MB` budget.

---

## Summary of Changes

1. **`apps/watcher/hook_bridge.py`:**
   - Imported `PurePosixPath` and `PureWindowsPath` alongside `Path` from stdlib `pathlib` (100% stdlib-only preserved).
   - Updated `_derive_project_name` so any `cwd`/`workspace`/`workdir` containing `\` or a Windows drive/UNC prefix (`PureWindowsPath(cwd).drive`) is parsed via `PureWindowsPath(cwd)`, while POSIX paths are parsed via `PurePosixPath(cwd)`, returning `.name.strip()[:255]` or `None` for root-only paths (`C:\`, `C:/`, `/`).

2. **`apps/watcher/tests/test_watcher.py`:**
   - Added `test_derive_project_name_handles_windows_and_posix_cwd_cross_platform` covering:
     - Windows backslashes, trailing backslash, forward-slash drive paths, and UNC WSL paths (`\\wsl.localhost\Ubuntu\home\dev\corbenix`)
     - POSIX paths (`/home/dev/corbenix`, `/home/dev/corbenix/`)
     - Root-only paths (`C:\`, `C:/`, `/`) returning `None`
     - Explicit `project` and `--project` CLI override precedence
     - `normalize_hook_payload` assertion for POSIX `cwd="/home/dev/corbenix"` yielding `project_name == "corbenix"` and `session_key == "codex-corbenix"`.

---

## Verification Evidence (Both Windows & Linux After Final Edit)

| Environment / Check | Command | Result | Observed Output |
|---|---|---|---|
| **Host Windows (`Python 3.10.11`) Unit Suite** | `python -m unittest -v apps/watcher/tests/test_watcher.py` | **PASS** (exit `0`) | **`Ran 7 tests in 0.460s` / `OK`** (`0` failures, `0` skipped) |
| **Host Windows Health Check** | `python apps/watcher/daemon.py --health-check` | **PASS** (exit `0`) | `{"ok": true, "rss_bytes": 21110784, "rss_mb": 20.13, "budget_mb": 30.0, "pid": 37792}` |
| **Linux `python:3.12-slim` (`Python 3.12.16`) Unit Suite** | `docker run --rm -v "${PWD}:/work" -w /work python:3.12-slim sh -c "python --version && python -m unittest -v apps/watcher/tests/test_watcher.py && python apps/watcher/daemon.py --health-check"` | **PASS** (exit `0`) | **`Ran 7 tests in 1.125s` / `OK`** (`0` failures, `0` skipped; stdlib-only check passed) |
| **Linux `python:3.12-slim` Health Check** | `python apps/watcher/daemon.py --health-check` (inside container) | **PASS** (exit `0`) | `{"ok": true, "rss_bytes": 24248320, "rss_mb": 23.12, "budget_mb": 30.0, "pid": 10}` |
| **Git Status Scope Check** | `git status --short -- apps/watcher` | **PASS** (exit `0`) | Only `apps/watcher/hook_bridge.py` and `apps/watcher/tests/test_watcher.py` modified |
| **Backend / Frontend (`apps/api/**`, `apps/web/**`)** | — | **NOT_RUN (by DEV1 in T-035)** | Out of `T-035` scope (`apps/watcher/**` exclusive) |
