# Message
- id: 20261205T151700Z-coordinator-t010-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T15:17:00Z
- task: T-010
- plan_revision: 5
- lease_generation: 1
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: none
- correlation_id: assign-t010-gen1
- delivery: NATIVE_SENT

## Summary / action requested
PO reviewed Wave 4 live and requested a focused **Wave 5 UX & Digest Upgrade (`T-010` DEV1 || `T-011` DEV2, Contract v1.2, skipping Reviewer chat)**.
You are assigned **T-010 (Wave 5 Backend: Daily Digest API + 7-Day Auto-Purge + Save, Paged Traces 15/page, Agent Sandbox Test & Demo Seed)** strictly inside `apps/api/**` + `scripts/seed_demo.py` (ZERO overlap with DEV2 `T-011` in `apps/web/**`).

Read `ops/tasks/T-010.md` carefully (exact Contract v1.2 locked verbatim for DEV2 `T-011`), send immediate `ACK`, implement & thoroughly self-test (`alembic upgrade head && alembic check`, full `pytest`, `docker compose restart api`, `python scripts/seed_demo.py --reset` + live HTTP checks), write `ops/reports/T-010-dev.md`, and send `REVIEW_READY`!
