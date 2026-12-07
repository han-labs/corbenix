# Assignment: T-035 (Fix GitHub Actions CI Linux Watcher Test Failure)
- From: Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`)
- To: Dev1 (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- Task Card: `ops/tasks/T-035.md` (`rev-1`, `lease-035-1`)
- Exclusive Scope: `apps/watcher/**`, `ops/reports/T-035-dev.md` (do NOT commit/push).
- Reproduce & fix `python -m unittest apps/watcher/tests/test_watcher.py` failure on Linux (`ubuntu-latest` CI), verify PASS on BOTH Windows host and Linux `python:3.12-slim`, write `ops/reports/T-035-dev.md`, reply `REVIEW_READY`.
