# Message
- id: 20261205T133500Z-coordinator-t007-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV2
- created_at_utc: 2026-12-05T13:35:00Z
- task: T-007
- plan_revision: 3
- lease_generation: 1
- actual_worker_id: 5e8459d6-d4cd-47c1-9118-dd597fd0da62
- reply_to: none
- correlation_id: assign-t007-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Wave 2 (`T-003` + `T-004` + `T-005B`) is 100% DONE and committed cleanly (`71/71` pytest PASS, live `/inbox/*` & `/approvals/*` now active on `:8000`)!
You are assigned **T-007 (Wave 3 Integration, Attribution/License `Huynh Gia Han`, Seed Demo, Restart HITL Script, Plain-VN Rhythm Copy & Full Live Browser E2E #1–#6)** — running **100% in parallel** with DEV1 (`T-006` strictly inside `apps/api/tests/evals/**`).

1. Read `ops/tasks/T-007.md`, `docs/SPEC.md` (`REQ-019`), and `docs/TEST_STRATEGY.md` §2.
2. Send an immediate **ACK** (`task: T-007`, `plan_revision: 3`, `lease_generation: 1`, `correlation_id: assign-t007-gen1`) before editing files.
3. Implement strictly inside `T-007` Allowed paths (NEVER touch `apps/api/tests/evals/**`!):
   - **`LICENSE`** (Apache License 2.0, `Copyright 2026 Huynh Gia Han`), **`NOTICE`** (mandatory open-source attribution + explicit Brand/Trademark reservation for **Corbenix** name & official castle-corner logo `assets/logo-corbenix-official.jpg`), and polished **`README.md`** (quickstart `docker compose up -d --build`, `.env.example`, `scripts/seed_demo.py`, `pytest`, prominent **"Created by Huynh Gia Han"**, official logo preview, License & Brand Trademark section, zero personal hardcoded paths/secrets).
   - **Plain-Vietnamese `rhythm_service.py` copy polish:** update `apps/api/app/modules/planning/rhythm_service.py` (and `test_api_and_scheduler.py` if needed) so `/api/v1/rhythm/preview` replaces `"Tầng 1"`/`"Tầng 2"`/`"HITL"` with natural Vietnamese (`3 việc ưu tiên hôm nay`, `Tổng quan các mảng`, `Chờ duyệt`).
   - **`scripts/seed_demo.py`:** super clean, idempotent 1-command disposable Vietnamese demo seeder (via live API `:8000` or `--reset`) creating 6 realistic tasks across all 4 life areas (including 1 overdue, 3 same-day to show Overload warning, 1 captured via `/inbox/capture` so `Xem tin nhắn gốc` works, 1 pending HITL approval in `Chờ duyệt`, and 2 context items so `Tài liệu liên quan` works!) — so PO can test EVERYTHING effortlessly in 1 command!
   - **`scripts/verify_restart_hitl.ps1`:** host PowerShell script proving real HITL pause -> `docker compose restart api` -> `/api/v1/health` 200 -> `/approvals/{id}/resolve` 200 once -> `409` duplicate idempotent -> cleanup.
   - **Full Live Browser E2E Journeys #1–#6 (Desktop `1440x900` against live `:5173` <-> `:8000` <-> Postgres):**
     1. Auth wrong token `401` + unlock `200`
     2. Calm Medieval–Vintage brand/logo/footer & zero banned jargon check
     3. Hero 1-line Quick-Add + Complete/Edit/Pin/Star/Delete + `F5` reload persistence
     4. AI Quick Capture (`/inbox/capture`) -> `Mới từ hộp thư` -> `Xem tin nhắn gốc` drawer (`GET /inbox/{raw_id}`)
     5. `Chờ duyệt` HITL pending approval -> Approve (and Reject) -> `F5` reload persistence
     6. `Thống kê` tab real traces & monthly cost + `Tóm tắt ngày` clean Vietnamese preview + `Trạm tác tử` standby
   - Capture `docker stats --no-stream` RSS (<= 1.2 GB) and run `pytest tests/unit tests/integration` + frontend `typecheck`/`lint`/`test`/`build` if any web fix was made.
   - Note: leave DB clean after E2E verification (or run `seed_demo.py` only when PO runs it — actually let's leave DB clean for `G5-WBR`, and once `G5-WBR` PASSES we can seed demo data for PO!).
4. Write `ops/reports/T-007-dev.md` and send `REVIEW_READY`!

## References / evidence
- `ops/tasks/T-007.md`
- `docs/SPEC.md` (`REQ-019`)
- `docs/TEST_STRATEGY.md`

## Blockers / next step / ACK requested
Immediate `ACK` (`assign-t007-gen1`), implement & thoroughly self-test `T-007` (including all 6 live browser journeys & `verify_restart_hitl.ps1`), then send `REVIEW_READY`.
