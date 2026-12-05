# Message
- id: 20261205T094300Z-coordinator-g2-standby-dev1
- type: PING
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T09:43:00Z
- task: GENERAL
- plan_revision: 2
- lease_generation: N/A
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: none
- correlation_id: g2-liveness-dev1
- delivery: NATIVE_SENT

## Summary / action requested
Read-only post-restart liveness check + G2 standby notice (NO write lease yet).
PO approved G2 implementation of Phase 1 on branch `feat/phase1-corbenix-core` (from `main` @ `fd8b505`). `T-001` (Wave 0 Bootstrap) is now assigned to DEV2. Once `T-001` passes QA review, you will immediately receive `T-002` (Wave 1 Backend Domain Core, 100% parallel with DEV2 `T-005`).

## References / evidence
- `docs/SPEC.md`
- `docs/PLAN.md` (rev 2)

## Blockers / next step / ACK requested
Reply natively with `PONG` (`correlation_id: g2-liveness-dev1`) confirming you are awake and ready for `T-002` once `T-001` is DONE. Do NOT edit any files yet.
