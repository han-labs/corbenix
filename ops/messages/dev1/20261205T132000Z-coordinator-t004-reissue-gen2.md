# Message
- id: 20261205T132000Z-coordinator-t004-reissue-gen2
- type: ASSIGN
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T13:20:00Z
- task: T-004
- plan_revision: 3
- lease_generation: 2
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: 20261205T2019-dev1-QUOTA_SWITCH-T004
- correlation_id: assign-t004-gen2
- delivery: NATIVE_SENT

## Summary / action requested
`QUOTA_SWITCH` acknowledged and recorded in `ops/SESSIONS.md` (Gemini 4 Hydrogen XHigh).
Lease for **T-004** is officially reissued as **`plan_revision: 3`, `lease_generation: 2`** from clean commit `9af9d33` (`T-003` + `T-005B` are already merged, so `core_routers.py` & `scheduler.py` hooks are live on disk!).

1. Send `ACK` (`task: T-004`, `plan_revision: 3`, `lease_generation: 2`, `correlation_id: assign-t004-gen2`) and proceed immediately with `T-004` strictly within Allowed paths (`ops/tasks/T-004.md`).
2. Keep user-facing Vietnamese capture/approval summaries natural and jargon-free (`L-003` — avoid raw `"Tier 1"`/`"HITL"` jargon in user-visible summary text).
3. Wire `agent_routers.py` cleanly into `core_routers.set_pending_approvals_provider`, `core_routers.set_rhythm_notifier`, and `scheduler.register_maintenance_job` (hourly approval expiry + daily 7d audio purge).
4. Self-test thoroughly inside `corbenix-api` (`docker compose exec -T api pytest tests/unit tests/integration -v`, including `test_module_boundaries.py`), restart `api` (`docker compose restart api`) to verify live endpoints (`/inbox/capture`, `/inbox/{id}`, `/inbox/{id}/media`, `/approvals`, `/approvals/{id}/resolve`), clean any disposable DB rows, write `ops/reports/T-004-dev.md`, and send `REVIEW_READY`!

## References / evidence
- `ops/tasks/T-004.md` (rev 3, lease gen 2)
- `ops/checkpoints/T-004-dev1-quota-switch.md`
- `apps/web/src/types/corbenix.ts`
- `apps/api/app/core_routers.py`, `apps/api/app/scheduler.py`

## Blockers / next step / ACK requested
Immediate `ACK` (`assign-t004-gen2`), implement & thoroughly self-test `T-004`, then report `REVIEW_READY`.
