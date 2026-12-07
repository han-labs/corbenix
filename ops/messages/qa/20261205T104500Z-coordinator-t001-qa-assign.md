# Message
- id: 20261205T104500Z-coordinator-t001-qa-assign
- type: ASSIGN
- from: COORDINATOR
- to: QA
- created_at_utc: 2026-12-05T10:45:00Z
- task: T-001
- plan_revision: 2
- lease_generation: 1
- actual_worker_id: bf30525b-f8fe-4b1b-a152-33bddb5ef743
- reply_to: none
- correlation_id: qa-t001-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Independent G4 Task Review for **T-001 (Wave 0 Monorepo Bootstrap, Docker Compose, DB Schema & Router Stubs)** — read-only on source code (report write `ops/reports/T-001-review.md` only).

DEV2 (`5e8459d6-d4cd-47c1-9118-dd597fd0da62`) has reported `REVIEW_READY` (`ops/reports/T-001-dev.md`) with the Docker Compose stack currently up (`corbenix-postgres`, `corbenix-api`, `corbenix-web`).

Please independently audit and verify ALL `AC-T001-01`..`AC-T001-05`:
1. Inspect actual files & diff (`docker-compose.yml`, `.env.example`, `apps/api/pyproject.toml`, `apps/api/alembic/env.py`, `0001_initial_schema.py`, `apps/api/app/{main,config,core_routers,agent_routers}.py`, `apps/api/app/core/db.py`, `apps/api/app/modules/*/models.py`, `apps/web/{package.json,vite.config.ts,public/*}`) against `docs/SPEC.md` Contract v1.0 & `ops/tasks/T-001.md` (including checking module-isolation readiness for Wave 1/2, `corbenix_unaccent` IMMUTABLE wrapper/triggers, `pending_approvals` partial unique index, `include_object` checkpoint filter, author `Huynh Gia Han`, official logo preservation, and no secrets committed).
2. Independently run targeted checks (`docker compose exec -T api alembic check`, `docker compose exec -T api pytest tests/unit/test_health_and_schema.py -v`, `Invoke-RestMethod http://localhost:8000/api/v1/health`, `npm --prefix apps/web run typecheck && npm --prefix apps/web run lint && npm --prefix apps/web run build`, `docker stats --no-stream`) and verify `http://localhost:5173/` live if needed (including checking DEV2's note on Workbox `navigateFallbackDenylist`).
3. Write `ops/reports/T-001-review.md` with severity/evidence and verdict (`PASS` / `NEEDS_FIX` / `BLOCKED`), then send `QA_RESULT` natively to Coordinator `39d038bd-0be2-4b67-b399-ef97c4f9640b` (`correlation_id: qa-t001-gen1`).

## References / evidence
- `ops/tasks/T-001.md`
- `ops/reports/T-001-dev.md`
- `docs/SPEC.md`
- `docs/PLAN.md` (rev 2)
- `docs/TEST_STRATEGY.md`

## Blockers / next step / ACK requested
Send `QA_RESULT` (`PASS` / `NEEDS_FIX` / `BLOCKED`) + `ops/reports/T-001-review.md` to Coordinator. Do NOT edit application source files.
