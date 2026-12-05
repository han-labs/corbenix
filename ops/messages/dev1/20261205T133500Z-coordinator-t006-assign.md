# Message
- id: 20261205T133500Z-coordinator-t006-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T13:35:00Z
- task: T-006
- plan_revision: 3
- lease_generation: 1
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: 20261205T2033-dev1-REVIEW_READY-T004
- correlation_id: assign-t006-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Awesome job on `T-004` (`71/71` pytest + real container restart HITL PASS) — audited directly and committed cleanly!
You are assigned **T-006 (Wave 3 Vietnamese Golden Dataset >= 30 Samples & Automated Eval Runner)** — running **100% in parallel** with DEV2 (`T-007`).

1. Read `ops/tasks/T-006.md` and `docs/TEST_STRATEGY.md` §1B.
2. Send an immediate **ACK** (`task: T-006`, `plan_revision: 3`, `lease_generation: 1`, `correlation_id: assign-t006-gen1`) before editing files.
3. Implement strictly inside `apps/api/tests/evals/**` (NEVER touch `README.md`, `LICENSE`, `NOTICE`, `scripts/**`, `apps/web/**`, `rhythm_service.py`, or `docker-compose.yml` — those are owned by DEV2 `T-007` in parallel!):
   - `golden_dataset_vi.json`: >= 30 realistic Vietnamese capture samples spanning all 4 life areas, relative VN dates ("chiều mai", "thứ 6 tuần sau", "cuối tuần"), embedded URLs/context notes, mixed IT/VN terms (*FastAPI, pgvector, PR, deploy*), indirect prompt injection attempts, and risky edit/delete/reschedule chat requests triggering HITL.
   - `conftest.py`, `runner.py`, `test_evals.py`: run through real Postgres + `InboxGraph` + Lossless Guardrail with deterministic rule-based `StubProvider` (ZERO dataset-ID lookup!), verify Zero-Drop Recall **>= 95%**, Extraction Accuracy, HITL accuracy, zero unauthorized mutations on prompt injection, print structured quantitative metrics summary (Recall, Accuracy, HITL, p95 local latency ms, projected monthly USD cost vs <= \$5/month), and wire `--live` CLI option cleanly (skipping clearly without fabricating results when real keys are absent).
4. Self-test with `docker compose exec -T api pytest tests/evals -v -s`, clean up any disposable test rows, write `ops/reports/T-006-dev.md`, and send `REVIEW_READY`!

## References / evidence
- `ops/tasks/T-006.md`
- `docs/TEST_STRATEGY.md`

## Blockers / next step / ACK requested
Immediate `ACK` (`assign-t006-gen1`), implement & run `pytest tests/evals -v -s`, then send `REVIEW_READY`.
