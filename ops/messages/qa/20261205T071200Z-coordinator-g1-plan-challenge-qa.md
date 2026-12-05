# Message
- id: 20261205T071200Z-coordinator-g1-plan-challenge-qa
- type: REQUEST
- from: COORDINATOR
- to: QA
- created_at_utc: 2026-12-05T07:12:00Z
- task: G1-PLAN-CHALLENGE
- plan_revision: 1
- lease_generation: N/A
- actual_worker_id: bf30525b-f8fe-4b1b-a152-33bddb5ef743
- reply_to: none
- correlation_id: g1-plan-challenge-20261205
- delivery: NATIVE_SENT

## Summary / action requested
Independent read-only QA challenge of frozen Phase 1 `docs/SPEC.md`, `docs/PLAN.md` (rev 1), and `docs/TEST_STRATEGY.md` before G2 build authorization.
Check for: file-scope overlaps between T-001..T-007, missing contracts/migrations/edges (e.g. `apps/api/app/main.py` router registration ownership!), LangGraph `AsyncPostgresSaver` schema/connection pool traps, HITL/Telegram concurrency gaps, Vietnamese FTS/pgvector pitfalls, or untestable ACs.

## References / evidence
- `docs/SPEC.md`
- `docs/PLAN.md`
- `docs/TEST_STRATEGY.md`

## Blockers / next step / ACK requested
Write concise challenge findings to `ops/messages/coordinator/20261205T071500Z-qa-plan-challenge.md` and reply natively to `39d038bd-0be2-4b67-b399-ef97c4f9640b`. Read-only.
