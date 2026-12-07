# Assignment: T-029 (Wave P3-7 Backend)
- From: Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`)
- To: Dev1 (`bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- Task Card: `ops/tasks/T-029.md` (`rev-1`, `lease-029-1`)
- Exclusive Scope: `apps/api/**`, `ops/reports/T-029-dev.md`
- Branch: `feat/phase3-digest-rag-selfhost` (do NOT commit/push).
- CRITICAL: PO has live API keys & Telegram config in PostgreSQL — never wipe `agent_configs` or user data!
- Please read `docs/LESSONS_LEARNED.md` + `ops/tasks/T-029.md`, ACK, implement, run `alembic upgrade head && alembic check` + full `pytest` + rebuild `corbenix-api`, write `ops/reports/T-029-dev.md`, and message Coordinator `REVIEW_READY`.
