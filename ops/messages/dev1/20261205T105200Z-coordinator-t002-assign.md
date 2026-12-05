# Message
- id: 20261205T105200Z-coordinator-t002-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T10:52:00Z
- task: T-002
- plan_revision: 2
- lease_generation: 1
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: none
- correlation_id: assign-t002-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Wave 0 (`T-001`) passed independent QA (`ops/reports/T-001-review.md`) and is committed on `feat/phase1-corbenix-core`.
You are assigned **T-002 (Wave 1 Backend Domain Core)** — running **100% in parallel** with DEV2 (`T-005` strictly inside `apps/web/**`).

1. Read `ops/tasks/T-002.md`, `docs/SPEC.md` (§2–§3), `docs/PLAN.md` (rev 2), and existing `apps/api/app/**` from `T-001` (note QA advisory `ADV-T001-02`: `core/db.py` binds `_settings` at import time; design tests/deps cleanly around that).
2. Send an immediate **ACK** (`task: T-002`, `plan_revision: 2`, `lease_generation: 1`, `correlation_id: assign-t002-gen1`) before editing files.
3. Implement strictly within `T-002`'s Allowed paths (`apps/api/**` ONLY — NEVER touch `apps/web/**`, `main.py`, `core_routers.py`, `agent_routers.py`, `models.py`, or `alembic/**`):
   - `apps/api/app/core/security.py`: constant-time `hmac.compare_digest` Bearer auth dependency `require_bearer_auth` (so Wave 2 `T-003` & `T-004` import it cleanly!).
   - `apps/api/app/core/llm_router.py` + `apps/api/app/core/pricing.yaml` + `apps/api/app/prompts/**`: provider-agnostic router (`StubProvider` deterministic rule-based — NO dataset-ID lookup — plus Gemini Flash, Groq, OpenRouter), enforced 768-d embeddings with runtime assertion, versioned YAML prompt loader with SHA-256 content hash, zero hardcoded prompt strings in Python.
   - `apps/api/app/core/telemetry.py` + `apps/api/app/modules/telemetry/{repository,service}.py`: OTel-aligned trace/usage recording (`agent_traces`, `llm_usage_logs`) + monthly USD cost calculation from `pricing.yaml`.
   - `apps/api/app/modules/planning/{repository,sql_engine,service}.py`: deterministic SQL Tier-1 ranking (`tier1_pinned_at DESC NULLS LAST` -> `overdue` -> `is_important & due<=48h` -> `due_at ASC NULLS LAST` -> `is_important DESC` -> `created_at ASC` -> `id ASC`), `tier1_overflow_count` (`+N more`), Tier-2 100% across 4 fixed life areas (`work`, `study`, `personal_project`, `life`), VN-timezone (`Asia/Ho_Chi_Minh`) overload `>=3` deadlines/day (injected clock + midnight boundary test), stale `>5` days open tasks.
   - `apps/api/app/modules/memory/{repository,hybrid_search,service}.py`: Postgres `corbenix_unaccent` FTS + 768-d `pgvector` cosine HNSW fused via RRF (`k=60`) + relevance score floor for Context Pack assembly.
   - `apps/api/tests/unit/test_planning_memory_telemetry.py` & `apps/api/tests/unit/test_module_boundaries.py` (`INV-5` import boundary enforcement).
4. Self-test inside `corbenix-api` Docker container (`docker compose exec -T api pytest tests/unit -v`, note `corbenix-api` mounts/builds from image so rebuild `docker compose up -d --build api` if code isn't bind-mounted — check `docker-compose.yml`!), write `ops/reports/T-002-dev.md`, and send `REVIEW_READY` natively + mailbox to Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`).

## References / evidence
- `ops/tasks/T-002.md`
- `docs/SPEC.md`
- `docs/PLAN.md` (rev 2)
- `ops/reports/T-001-review.md`

## Blockers / next step / ACK requested
Immediate `ACK` (`correlation_id: assign-t002-gen1`), then implement & self-test `T-002` and send `REVIEW_READY`.
