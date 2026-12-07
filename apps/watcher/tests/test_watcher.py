"""Unit & RSS memory budget tests for stdlib-only Windows Watcher (`apps/watcher`)."""

from __future__ import annotations

import ast
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

WATCHER_DIR = Path(__file__).resolve().parents[1]
REPO_APPS_DIR = WATCHER_DIR.parent
if str(REPO_APPS_DIR) not in sys.path:
    sys.path.insert(0, str(REPO_APPS_DIR))

from watcher import _common, daemon, hook_bridge  # noqa: E402


class TestWatcherStdlibAndRss(unittest.TestCase):
    """AC-T015-04: stdlib-only imports and < 30 MB RSS runtime footprint."""

    def test_watcher_runtime_uses_stdlib_imports_only(self) -> None:
        stdlib_names = getattr(sys, "stdlib_module_names", set())
        self.assertTrue(stdlib_names, "Python 3.10+ stdlib_module_names required")

        allowed_local = {"watcher"}
        for py_file in sorted(WATCHER_DIR.glob("*.py")):
            tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".", 1)[0]
                        self.assertIn(
                            top,
                            stdlib_names | allowed_local,
                            f"{py_file.name} imports non-stdlib module {top!r}",
                        )
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".", 1)[0]
                    self.assertIn(
                        top,
                        stdlib_names | allowed_local,
                        f"{py_file.name} imports non-stdlib module {top!r}",
                    )

    def test_daemon_health_check_rss_under_30mb(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(WATCHER_DIR / "daemon.py"), "--health-check"],
            capture_output=True,
            text=True,
            check=True,
        )
        payload = json.loads(proc.stdout.strip())
        self.assertTrue(payload["ok"], f"RSS exceeded 30 MB budget: {payload}")
        self.assertLess(payload["rss_bytes"], 30 * 1024 * 1024)
        self.assertGreater(payload["rss_bytes"], 0)


class TestHookBridgeNormalizationAndSafety(unittest.TestCase):
    """Hook bridge JSON normalization, state storage, rotating logs & fail-open behavior."""

    def test_normalizes_codex_and_antigravity_stdin_payloads(self) -> None:
        raw = {
            "tool": "antigravity",
            "conversation_id": "conv-abc-99",
            "cwd": "C:\\Users\\huynh\\Study\\Ideas Project\\corbenix",
            "event": "approval_requested",
            "command": "npm run build",
        }
        payload, pid = hook_bridge.normalize_hook_payload(raw, None)
        self.assertEqual(payload["tool_name"], "antigravity")
        self.assertEqual(payload["session_key"], "conv-abc-99")
        self.assertEqual(payload["project_name"], "corbenix")
        self.assertEqual(payload["status"], "waiting_approval")
        self.assertTrue(payload["is_long_command"])
        self.assertIn("npm run build", payload["summary"])
        self.assertIsNone(pid)

    def test_derive_project_name_handles_windows_and_posix_cwd_cross_platform(self) -> None:
        cases = [
            ({"cwd": "C:\\Users\\huynh\\Study\\Ideas Project\\corbenix"}, None, "corbenix"),
            ({"cwd": "D:\\work\\my-repo\\"}, None, "my-repo"),
            ({"cwd": "C:/Users/dev/corbenix"}, None, "corbenix"),
            ({"cwd": "\\\\wsl.localhost\\Ubuntu\\home\\dev\\corbenix"}, None, "corbenix"),
            ({"cwd": "/home/dev/corbenix"}, None, "corbenix"),
            ({"cwd": "/home/dev/corbenix/"}, None, "corbenix"),
            ({"cwd": "C:\\"}, None, None),
            ({"cwd": "C:/"}, None, None),
            ({"cwd": "/"}, None, None),
            ({"cwd": "/home/dev/ignored", "project": "custom-repo"}, None, "custom-repo"),
            ({"cwd": "/home/dev/ignored", "project": "custom-repo"}, "cli-repo", "cli-repo"),
        ]
        for raw, cli_project, expected in cases:
            with self.subTest(raw=raw, cli_project=cli_project):
                self.assertEqual(hook_bridge._derive_project_name(raw, cli_project), expected)

        posix_payload, _ = hook_bridge.normalize_hook_payload(
            {"tool": "codex", "cwd": "/home/dev/corbenix", "status": "running"},
            None,
        )
        self.assertEqual(posix_payload["project_name"], "corbenix")
        self.assertEqual(posix_payload["session_key"], "codex-corbenix")

    def test_run_hook_bridge_writes_state_and_fails_open_when_offline(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            state_dir = Path(tmp) / "sessions"
            log_dir = Path(tmp) / "logs"

            def offline_post(*_args, **_kwargs):
                return False, None, "ConnectionRefusedError: mocked offline"

            stdin_stream = io.StringIO(
                json.dumps(
                    {
                        "tool_name": "codex",
                        "session_id": "sess/../unsafe-key",
                        "project": "corbenix",
                        "status": "completed",
                        "message": "Done phase 2 task",
                        "pid": os.getpid(),
                    }
                )
            )

            with patch.dict(
                os.environ,
                {
                    _common.STATE_DIR_ENV: str(state_dir),
                    _common.LOG_DIR_ENV: str(log_dir),
                    _common.DEFAULT_TOKEN_ENV: "tok-test",
                },
                clear=False,
            ):
                try:
                    exit_code = hook_bridge.run_hook_bridge(
                        ["--api-url", "http://localhost:8000"],
                        stdin=stdin_stream,
                        post_fn=offline_post,
                    )
                    strict_code = hook_bridge.run_hook_bridge(
                        ["--api-url", "http://localhost:8000", "--strict", "--tool", "codex", "--session", "s2", "--status", "done"],
                        stdin=io.StringIO(""),
                        post_fn=offline_post,
                    )
                finally:
                    _common.close_logger_handlers("corbenix.watcher.hook")

            # Fails open by default so IDE hooks never crash when API is down
            self.assertEqual(exit_code, 0)
            self.assertEqual(strict_code, 1)

            state_files = sorted(state_dir.glob("*.json"))
            self.assertGreaterEqual(len(state_files), 1)
            # Traversal characters sanitized safely
            for file_path in state_files:
                self.assertNotIn("..", file_path.name)
            expected_path = _common.session_state_path("sess/../unsafe-key", state_dir=state_dir)
            self.assertTrue(expected_path.exists())
            saved = json.loads(expected_path.read_text(encoding="utf-8"))
            self.assertEqual(saved["status"], "done")
            self.assertIsNone(saved["last_reported_status"])
            self.assertTrue((log_dir / "watcher.log").exists())


class TestDaemonResilienceAndDedup(unittest.TestCase):
    """Daemon sleep/wake clock jumps, dead PID error reporting, long builds & client dedup."""

    def test_detect_sleep_wake_jump_handles_both_s3_and_modern_standby(self) -> None:
        # Normal 15s tick -> no jump
        self.assertIsNone(daemon.detect_sleep_wake_jump(100.0, 115.0, 1000.0, 1015.0, 15.0))
        # Classic sleep where monotonic paused while wall jumped 300s
        jumped_s3 = daemon.detect_sleep_wake_jump(100.0, 115.0, 1000.0, 1315.0, 15.0)
        self.assertIsNotNone(jumped_s3)
        # Modern standby where both monotonic and wall jumped ahead 120s
        jumped_s0ix = daemon.detect_sleep_wake_jump(100.0, 220.0, 1000.0, 1120.0, 15.0)
        self.assertIsNotNone(jumped_s0ix)

    def test_sweep_suppresses_stalled_on_sleep_wake_and_respects_long_command_window(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            state_dir = Path(tmp) / "sessions"
            state_dir.mkdir(parents=True, exist_ok=True)
            base_wall = 1_765_000_000.0

            hook_bridge.write_local_session_state(
                {
                    "tool_name": "codex",
                    "session_key": "quick-sess",
                    "project_name": "corbenix",
                    "status": "running",
                    "summary": "Editing file",
                    "is_long_command": False,
                },
                pid=os.getpid(),
                reported_ok=True,
                state_dir=state_dir,
                now_epoch=base_wall - 600.0,
            )
            hook_bridge.write_local_session_state(
                {
                    "tool_name": "codex",
                    "session_key": "build-sess",
                    "project_name": "corbenix",
                    "status": "running",
                    "summary": "[long_command] docker build",
                    "is_long_command": True,
                },
                pid=os.getpid(),
                reported_ok=True,
                state_dir=state_dir,
                now_epoch=base_wall - 600.0,
            )

            sent_payloads: list[dict] = []

            def record_post(payload: dict, **_kwargs):
                sent_payloads.append(payload)
                return True, {"notified": True}, None

            # 1. On wake reset: zero false stalled alerts, grace timers refreshed cleanly
            res_wake = daemon.sweep_local_sessions_once(
                state_dir=state_dir,
                api_url="http://localhost:8000",
                api_token="tok",
                now_wall=base_wall,
                sleep_wake_reset=True,
                pid_alive_fn=lambda _p: True,
                post_fn=record_post,
            )
            self.assertEqual(res_wake, [])
            self.assertEqual(sent_payloads, [])

            # Even normal tick right after wake stays calm because heartbeat was refreshed!
            res_after_wake = daemon.sweep_local_sessions_once(
                state_dir=state_dir,
                api_url="http://localhost:8000",
                api_token="tok",
                now_wall=base_wall + 15.0,
                sleep_wake_reset=False,
                pid_alive_fn=lambda _p: True,
                post_fn=record_post,
            )
            self.assertEqual(res_after_wake, [])

            # 2. Simulate 10m normal idle -> quick-sess stalled, build-sess stays running!
            res_10m = daemon.sweep_local_sessions_once(
                state_dir=state_dir,
                api_url="http://localhost:8000",
                api_token="tok",
                now_wall=base_wall + 600.0,
                sleep_wake_reset=False,
                pid_alive_fn=lambda _p: True,
                post_fn=record_post,
            )
            self.assertEqual(len(res_10m), 1)
            self.assertEqual(res_10m[0]["session_key"], "quick-sess")
            self.assertEqual(res_10m[0]["status"], "stalled")

            # 3. Dead PID on build-sess reports `error` once and deduplicates on next tick!
            res_dead = daemon.sweep_local_sessions_once(
                state_dir=state_dir,
                api_url="http://localhost:8000",
                api_token="tok",
                now_wall=base_wall + 615.0,
                sleep_wake_reset=False,
                pid_alive_fn=lambda _p: False,
                post_fn=record_post,
            )
            self.assertEqual(len(res_dead), 1)
            self.assertEqual(res_dead[0]["session_key"], "build-sess")
            self.assertEqual(res_dead[0]["status"], "error")

            # Repeating tick must NOT spam again
            res_dup = daemon.sweep_local_sessions_once(
                state_dir=state_dir,
                api_url="http://localhost:8000",
                api_token="tok",
                now_wall=base_wall + 630.0,
                sleep_wake_reset=False,
                pid_alive_fn=lambda _p: False,
                post_fn=record_post,
            )
            self.assertEqual(res_dup, [])


if __name__ == "__main__":
    unittest.main()
