# Message
- id: 20261205T094300Z-coordinator-g2-standby-qa
- type: PING
- from: COORDINATOR
- to: QA
- created_at_utc: 2026-12-05T09:43:00Z
- task: GENERAL
- plan_revision: 2
- lease_generation: N/A
- actual_worker_id: bf30525b-f8fe-4b1b-a152-33bddb5ef743
- reply_to: none
- correlation_id: g2-liveness-qa
- delivery: NATIVE_SENT

## Summary / action requested
Read-only post-restart liveness check + G2 standby notice (NO write lease).
PO approved G2 implementation of Phase 1 on branch `feat/phase1-corbenix-core` (from `main` @ `fd8b505`). `T-001` (Wave 0 Bootstrap) is now assigned to DEV2. As soon as DEV2 reports `REVIEW_READY` for `T-001`, you will be assigned independent G4 task review (`ops/reports/T-001-review.md`).

## References / evidence
- `docs/SPEC.md`
- `docs/PLAN.md` (rev 2)
- `docs/TEST_STRATEGY.md`
- `ops/tasks/T-001.md`

## Blockers / next step / ACK requested
Reply natively with `PONG` (`correlation_id: g2-liveness-qa`) confirming you are awake and ready for `T-001` independent QA review. Do NOT edit any source files.
