# Message
- id: 20261205T134900Z-coordinator-g5-wbr-assign
- type: ASSIGN
- from: COORDINATOR
- to: QA
- created_at_utc: 2026-12-05T13:49:00Z
- task: G5-WBR
- plan_revision: 3
- lease_generation: 1
- actual_worker_id: bf30525b-f8fe-4b1b-a152-33bddb5ef743
- reply_to: none
- correlation_id: g5-wbr-phase1-gen1
- delivery: NATIVE_SENT

## Summary / action requested
**MANDATORY GATE G5 — INDEPENDENT WHOLE-BRANCH REVIEW (`PHASE-1-CORE`)** — read-only on application source code (write report `ops/reports/PHASE-1-CORE-branch-review.md` & mailbox reply only).

All Phase 1 implementation tasks (`T-001`, `T-002`, `T-003`, `T-004`, `T-005`, `T-005B`, `T-006`, `T-007`) are complete and integrated cleanly on branch `feat/phase1-corbenix-core`.
- **Immutable `BASE_SHA` (`main`):** `fd8b50591483f236347dab2608cc18329ad459b4`
- **Integrated `HEAD_SHA` (`feat/phase1-corbenix-core`):** `ebe00dc6839575fd807d7e2362434734567ad89d`
- **Also inspect:** any current staged/unstaged/untracked relevant files (separate unrelated items if any).

Please execute a rigorous, independent whole-feature audit against `docs/SPEC.md` (`REQ-001`..`REQ-019`, all feature ACs, `L-003` calm Medieval–Vintage plain-Vietnamese UX) and `docs/TEST_STRATEGY.md`:
1. **Cumulative Diff & Cross-Module Audit (`git diff --stat fd8b50591483f236347dab2608cc18329ad459b4 ebe00dc6839575fd807d7e2362434734567ad89d`):**
   - Audit cross-task contracts (`apps/web/src/types/corbenix.ts` vs FastAPI routers), `INV-5` module boundaries, migrations (`alembic check`), LangGraph `AsyncPostgresSaver` & `interrupt()` re-execution safety, atomic HITL `pending -> resolving -> approved|rejected` + partial unique index, Bearer auth + Telegram allowlist + media path traversal + prompt injection defense, Zero-Drop pre-LLM commit + fail-open, `LICENSE` (Apache 2.0) / `NOTICE` / `README.md` (`Huynh Gia Han` attribution & Corbenix name/logo trademark reservation), and confirm zero committed secrets (`.env` gitignored).
2. **Independent Integrated Test Suite, Evals, Build & Resource Envelope:**
   - `docker compose exec -T api alembic check`
   - `docker compose exec -T api pytest tests/unit tests/integration tests/evals -v -s` (verify >= 30 VN samples, >= 95% Zero-Drop Recall, zero dataset-ID cheating in `StubProvider`)
   - `npm --prefix apps/web run typecheck && npm --prefix apps/web run lint && npm --prefix apps/web run test && npm --prefix apps/web run build`
   - `.\scripts\verify_restart_hitl.ps1` (real host-shell container restart HITL + `409` idempotency)
   - `docker stats --no-stream` (combined `postgres` + `api` + `web` RSS <= 1.2 GB)
3. **Independent Live Browser E2E Journeys #1–#6 (against real `:5173` <-> `:8000` <-> Postgres):**
   - Use `python scripts/seed_demo.py --reset` to seed realistic Vietnamese data, then navigate `http://localhost:5173` as a real user (`1440x900` desktop primary + quick overflow check):
     - Auth wrong-token `401` + unlock `200`
     - Calm Medieval–Vintage Castle-Slate sidebar + Warm Parchment aesthetic, official logo, `Corbenix · by Huynh Gia Han` footer, ZERO banned jargon (`Watchdog`, `Telemetry`, `Tier 1`, `Tier 2`, `HITL`, `Raw Provenance`)
     - Hero 1-line Quick-Add + Pin/Star/Edit/Complete/Delete + reload (`F5`) persistence
     - AI Quick Capture (`/inbox/capture`) -> `Xem tin nhắn gốc` provenance drawer
     - `Chờ duyệt` HITL approve/reject + reload persistence
     - `Thống kê` real traces/cost + `Tóm tắt ngày` plain-Vietnamese preview + `Trạm tác tử` calm Phase-2 standby
   - Verify `0` uncaught console errors & `0` unexpected 4xx/5xx; leave DB clean or seeded cleanly (note exact state in report).
4. **Verdict & Report:**
   - Write `ops/reports/PHASE-1-CORE-branch-review.md` with exact `BASE_SHA`, `HEAD_SHA`, all commands/exit codes, `BROWSER_HOST_FACTS`, concrete findings (severity, repro, file/line), and verdict (`PASS` / `NEEDS_FIX` / `BLOCKED` — zero unresolved Critical/High defects & zero missing mandatory checks for `PASS`).
   - Send `QA_RESULT` natively to Coordinator `39d038bd-0be2-4b67-b399-ef97c4f9640b` (`correlation_id: g5-wbr-phase1-gen1`). Do NOT merge/push or edit application source files.

## References / evidence
- `docs/SPEC.md` (`REQ-001`..`REQ-019`)
- `docs/PLAN.md` (rev 3)
- `docs/TEST_STRATEGY.md`
- `ops/reports/T-001-review.md`, `T-002-review.md`, `T-003-dev.md`, `T-004-dev.md`, `T-005B-dev.md`, `T-006-dev.md`, `T-007-dev.md`

## Blockers / next step / ACK requested
Immediate `ACK` or direct execution -> `ops/reports/PHASE-1-CORE-branch-review.md` + `QA_RESULT` (`PASS` / `NEEDS_FIX` / `BLOCKED`).
