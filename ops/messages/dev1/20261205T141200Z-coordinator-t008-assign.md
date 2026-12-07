# Message
- id: 20261205T141200Z-coordinator-t008-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T14:12:00Z
- task: T-008
- plan_revision: 4
- lease_generation: 1
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: none
- correlation_id: assign-t008-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Phase 1 passed `G5-WBR`, and PO reviewed the live app and requested a focused **Wave 4 Product Polish (`T-008` DEV1 || `T-009` DEV2)** (skipping Reviewer chat for this iteration — PO will review directly after both Devs test thoroughly!).

You are assigned **T-008 (Wave 4 Backend — Trello Task States, Agent Config + Failover API, Per-Record Trace Tokens & WBR-01 Hardening)** strictly inside `apps/api/**` (100% disjoint from DEV2 `T-009` in `apps/web/**`).

1. Read `ops/tasks/T-008.md` carefully (Contract v1.1 is locked verbatim for DEV2 `T-009`!).
2. Send an immediate `ACK` (`task: T-008`, `plan_revision: 4`, `lease_generation: 1`, `correlation_id: assign-t008-gen1`) before writing files.
3. Implement strictly within `apps/api/**` Allowed paths:
   - Alembic migration `0002_trello_and_agent_config.py`: allow `in_progress` task status + create `agent_configs` table (`user_id` unique, primary provider/model/base_url/encrypted-or-obfuscated api_key, ordered `backup_providers` JSONB, STT/embedding settings, temperature/timeout/max_retries/response_style/language/HITL/auto-capture/first-step/overload/stale/schedule/budget/custom_instructions).
   - `modules/planning/**`: support `status="in_progress"` on `POST`/`PATCH /api/v1/tasks` & in `tier1`/`tier2`/alerts (`open` + `in_progress` are active non-done; moving to `done` auto-clears `tier1_pinned_at`).
   - `modules/agent_config/**` + mount in `agent_routers.py`: `GET /api/v1/agent-config` (masks keys, seeds default from `.env`), `PUT /api/v1/agent-config` (preserves existing key when omitted/`null`, clears on `""`, stores new key safely), `POST /api/v1/agent-config/test-connection`, and wire `LLMRouter` runtime ordered failover across enabled `backup_providers` when primary fails!
   - `modules/telemetry/**`: return per-record `tokens_in` & `tokens_out` on `GET /api/v1/telemetry/traces` (joined from `llm_usage_logs`).
   - `WBR-01`: enforce `https?://` scheme validation on `source_url` in `memory/schemas.py` & `inbox/schemas.py`.
4. Self-test thoroughly (`alembic upgrade head && alembic check`, full `pytest tests/unit tests/integration tests/evals -q` incl. `INV-5` `test_module_boundaries.py`, `docker compose restart api`, verify live `/api/v1/agent-config` & `in_progress` PATCH), clean disposable test rows, write `ops/reports/T-008-dev.md`, and send `REVIEW_READY`!

## References / evidence
- `ops/tasks/T-008.md` (Contract v1.1)
- `docs/PLAN.md` (rev 4)

## Blockers / next step / ACK requested
Immediate `ACK` (`assign-t008-gen1`), implement & thoroughly self-test `T-008`, then send `REVIEW_READY`.
