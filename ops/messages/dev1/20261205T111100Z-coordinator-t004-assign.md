# Message
- id: 20261205T111100Z-coordinator-t004-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T11:11:00Z
- task: T-004
- plan_revision: 2
- lease_generation: 1
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: none
- correlation_id: assign-t004-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Wave 1 (`T-002` QA PASS + `T-005` DONE) is committed cleanly on `feat/phase1-corbenix-core`.
You are assigned **T-004 (Wave 2 Lossless Multimodal Inbox LangGraph, HITL Approvals & Telegram Bot)** — running **100% in parallel** with DEV2 (`T-003`).

1. Read `ops/tasks/T-004.md`, `docs/SPEC.md` (§2–§3), and **`apps/web/src/types/corbenix.ts`** (lock exact JSON field names for `InboxCaptureInput`, `InboxCaptureResponse`, `InboxRawRecord`, `PendingApproval`, `ApprovalResolveInput` so the React PWA works seamlessly!).
2. Send an immediate **ACK** (`task: T-004`, `plan_revision: 2`, `lease_generation: 1`, `correlation_id: assign-t004-gen1`) before editing files.
3. Implement strictly inside `T-004` Allowed paths (`apps/api/app/modules/inbox/**` excl. `models.py`, `apps/api/app/modules/approvals/**` excl. `models.py`, `apps/api/app/channels/{__init__,telegram_bot}.py`, new YAML prompts `apps/api/app/prompts/*.yaml` without touching `first_step.yaml`/`loader.py`, `apps/api/app/agent_routers.py`, `apps/api/tests/integration/test_inbox_hitl_telegram.py`):
   - NEVER touch `main.py`, `core_routers.py`, `scheduler.py`, `models.py`, `alembic/**`, or `apps/web/**`.
   - Use `require_bearer_auth` from `core/security.py`, `StubProvider.register_rule(prompt_name, fn)` for offline extraction rules, and keep `INV-5` (`test_module_boundaries.py`) green!
   - Enforce ALL invariants in `ops/tasks/T-004.md`: isolated `inbox_raw` commit before LLM, Lossless Guardrail (URL/date/clause anchor checks + max 1 repair retry + fail-open raw-backed `inbox_unreviewed=true` task), authenticated `GET /api/v1/inbox/{raw_id}/media` (401 without Bearer, 400/403 path traversal), 7-day audio purge keeping transcripts forever, LangGraph `AsyncPostgresSaver` (`psycopg_dsn`, `autocommit=True`, `prepare_threshold=0`), side-effect-safe preceding node BEFORE `interrupt()`, atomic `pending -> resolving -> approved|rejected` (`callback_data = str(approval_id)` UUID only), fresh-saver restart test in pytest, double-tap/expired negative tests, Telegram allowlist + `external_message_id` dedupe + prompt-injection defense, and safe optional hook binding in `agent_routers.py` (`set_pending_approvals_provider`, `register_maintenance_job`, `set_rhythm_notifier`).
4. Under PO's token-saving QA cadence, self-test VERY thoroughly inside `corbenix-api` (`docker compose exec -T api pytest tests/unit tests/integration/test_inbox_hitl_telegram.py -v`), write `ops/reports/T-004-dev.md`, and send `REVIEW_READY` natively + mailbox to Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`).

## References / evidence
- `ops/tasks/T-004.md`
- `apps/web/src/types/corbenix.ts`
- `docs/SPEC.md`

## Blockers / next step / ACK requested
Immediate `ACK` (`correlation_id: assign-t004-gen1`), then implement & self-test `T-004` thoroughly and send `REVIEW_READY`.
