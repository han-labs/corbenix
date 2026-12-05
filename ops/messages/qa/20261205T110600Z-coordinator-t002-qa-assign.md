# Message
- id: 20261205T110600Z-coordinator-t002-qa-assign
- type: ASSIGN
- from: COORDINATOR
- to: QA
- created_at_utc: 2026-12-05T11:06:00Z
- task: T-002
- plan_revision: 2
- lease_generation: 1
- actual_worker_id: bf30525b-f8fe-4b1b-a152-33bddb5ef743
- reply_to: none
- correlation_id: qa-t002-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Independent G4 Task Review for **T-002 (Wave 1 Backend Domain Core)** — read-only on source code (report write `ops/reports/T-002-review.md` only).
Note: DEV2 is actively writing `T-005` strictly inside `apps/web/**` in parallel; inspect ONLY `apps/api/**` for `T-002`!

Coordinator decisions confirmed on DEV1's report (`ops/reports/T-002-dev.md`):
- Design Decision #1 (Tier 1 fills up to 3 open tasks strictly following PO A3 / D-004 order): **APPROVED**.
- Design Decision #5 (Gemini default cosine floor `0.5` kept configurable/uncalibrated until `--live` eval): **APPROVED**.

Please independently inspect actual files and verify ALL `AC-T002-01`..`AC-T002-05`:
1. Audit `apps/api/app/core/{security,llm_router,telemetry}.py`, `pricing.yaml`, `apps/api/app/prompts/**`, `apps/api/app/modules/{planning,memory,telemetry}/**`, and `apps/api/tests/unit/{test_planning_memory_telemetry,test_module_boundaries}.py` against `docs/SPEC.md` & `ops/tasks/T-002.md` (check SQL determinism & VN midnight split, `corbenix_unaccent` FTS + `pgvector` HNSW + RRF `k=60` + 768-d enforcement, `hmac.compare_digest` + empty token rejection, prompt fence-escaping & zero hardcoded prompts, telemetry cost/trace accuracy, `INV-5` module boundary enforcement, and no secrets).
2. Independently run `docker compose exec -T api pytest tests/unit -v` against live Postgres.
3. Write `ops/reports/T-002-review.md` and send `QA_RESULT` (`PASS` / `NEEDS_FIX` / `BLOCKED`) natively to Coordinator `39d038bd-0be2-4b67-b399-ef97c4f9640b` (`correlation_id: qa-t002-gen1`).

## References / evidence
- `ops/tasks/T-002.md`
- `ops/reports/T-002-dev.md`
- `docs/SPEC.md`
- `docs/TEST_STRATEGY.md`

## Blockers / next step / ACK requested
Send `QA_RESULT` + `ops/reports/T-002-review.md` to Coordinator. Do NOT edit application source files.
