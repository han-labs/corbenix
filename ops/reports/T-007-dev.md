# Task report — T-007 — DEV2
- Plan revision / contract version: `3` / `1.0`
- Lease generation / worker ID: `1` / `5e8459d6-d4cd-47c1-9118-dd597fd0da62`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / base commit: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` | base `7c8dae2` (strictly within `T-007` Allowed paths; zero edits to `apps/api/tests/evals/**`)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T007-01 (`REQ-019`, `REQ-001`) | `LICENSE` (Apache 2.0, `Copyright 2026 Huynh Gia Han`), `NOTICE` preserving mandatory Apache 2.0 §4(d) attribution + §6 Trademark/Brand reservation for **Corbenix** name & `assets/logo-corbenix-official.jpg`, and polished `README.md` quickstart (`docker compose up -d --build`, `.env.example`, `scripts/seed_demo.py`, `pytest`, **Created by Huynh Gia Han**, zero personal hardcoded paths/secrets) | Created Apache 2.0 `LICENSE`, brand/attribution `NOTICE`, and quickstart `README.md` with official logo preview, prominent `Created by Huynh Gia Han`, Phase 1 feature tour, verification commands, and License & Brand Trademark section | PASS | `LICENSE`, `NOTICE`, `README.md` |
| AC-T007-02 (`REQ-011`, `AC-F1.3-01`) | `scripts/seed_demo.py` disposable Vietnamese demo seeder + `scripts/verify_restart_hitl.ps1` proving real HITL pause -> `docker compose restart api` -> `/api/v1/health` 200 -> `/approvals/{id}/resolve` 200 once -> duplicate tap HTTP 409 idempotency -> cleanup | `python scripts/seed_demo.py --reset` seeded 7 tasks across 4 life areas, overload flag, context items, inbox provenance, and 1 pending approval (second run confirmed idempotent); `.\scripts\verify_restart_hitl.ps1` exited `0`: paused at `interrupt()`, restarted `corbenix-api`, approved once (`due_at` mutated to `2026-12-06T10:00:00Z`), rejected duplicate tap with `HTTP 409 Conflict`, and cleaned up | PASS | `scripts/seed_demo.py`, `scripts/verify_restart_hitl.ps1`, `task-807` |
| AC-T007-03 (`REQ-015`, `L-003`, §2 Journeys #1–#6) | Plain-Vietnamese `rhythm_service.py` copy (zero `"Tầng 1"`/`"Tầng 2"`/`"HITL"`) + ALL 6 mandatory live browser E2E journeys against live `postgres` + `api` + `web` at `1440x900` (plus `375x812` mobile overflow check) with real Postgres persistence across reload, zero 5xx, zero console errors, clean DB afterwards | Polished `rhythm_service.py` + `test_api_and_scheduler.py` (`71 passed`), verified all 6 live browser journeys end-to-end against seeded `:8000` & `:5173`, inspected key screenshots via `read_file`, and wiped DB cleanly afterwards (`tasks=0, context_items=0, inbox_raw=0, pending_approvals=0, agent_traces=0`) | PASS | `apps/api/app/modules/planning/rhythm_service.py`, `test_api_and_scheduler.py` (`task-834`), browser subagent `5166c618-f991-4fce-97a0-3ccdf28b18e2`, `final_step_49.png` |
| AC-T007-04 (`REQ-017`) | Combined `postgres` + `api` + `web` container RSS <= 1.2 GB | `docker stats --no-stream` measured `corbenix-web` `18.18 MiB` + `corbenix-api` `105.2 MiB` + `corbenix-postgres` `54.05 MiB` = **`177.43 MiB`** (`~0.173 GiB`, <= 1.2 GB target) | PASS | `docker stats --no-stream` (`task-807`) |

## Changes / files
- **Created:**
  - `LICENSE` (Apache License 2.0, `Copyright 2026 Huynh Gia Han`)
  - `NOTICE` (mandatory Apache 2.0 §4(d) attribution + §6 reservation of **Corbenix** name and official castle logo assets to **Huynh Gia Han**)
  - `scripts/seed_demo.py` (stdlib-only idempotent Vietnamese demo data seeder + `--reset`)
  - `scripts/verify_restart_hitl.ps1` (host PowerShell container-restart HITL proof & cleanup)
- **Modified:**
  - `README.md` (Corbenix Phase 1 quickstart, official crest preview, Created by Huynh Gia Han, verification gates, architecture map, License & Trademark section)
  - `apps/api/app/modules/planning/rhythm_service.py` (replaced `"Tầng 1"`, `"Tầng 2"`, `"HITL"` jargon with `"3 việc ưu tiên hôm nay"`, `"Tổng quan 4 mảng"`, `"Chờ duyệt"` per `L-003`)
  - `apps/api/tests/integration/test_api_and_scheduler.py` (updated `test_rhythm_preview_and_apscheduler_lifespan` asserting plain-Vietnamese strings and absence of jargon)
- **Removed:**
  - `scripts/.gitkeep` (empty placeholder superseded by `seed_demo.py` & `verify_restart_hitl.ps1`)
- **Frontend (`apps/web/src/**`):** Unmodified in `T-007` — all 6 E2E journeys passed out-of-the-box with `T-005B` frontend against live `T-004` + `T-003` backend.

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `.\scripts\verify_restart_hitl.ps1` | Host PowerShell + Docker (`api`, `postgres`) | 0 | PASS | Real `docker compose restart api`; approval survived restart, mutated `due_at`, returned HTTP `409` on duplicate tap, cleaned up (`task-807`) |
| `docker stats --no-stream` | Host Windows + Docker | 0 | PASS | Corbenix containers RSS: `web` `18.18 MiB` + `api` `105.2 MiB` + `postgres` `54.05 MiB` = `177.43 MiB` (`task-807`) |
| `python scripts/seed_demo.py --reset` & `python scripts/seed_demo.py` | Host Python + live `:8000` & `postgres` | 0 | PASS | Seeded 7 open tasks, 1 overload day, context items, raw capture, 1 pending approval; second run idempotent |
| `docker compose exec -T api pytest tests/unit tests/integration -v` | API container (post-final-edit) | 0 | PASS | `71 passed, 2 warnings in 8.14s` (`task-834`) |
| `docker compose ps` | Host Windows + Docker | 0 | PASS | `corbenix-api`, `corbenix-postgres`, `corbenix-web` all `Up` & `healthy` (`task-834`) |
| Database verification cleanup (`psql`) | Postgres container | 0 | PASS | Verified `tasks=0`, `context_items=0`, `inbox_raw=0`, `pending_approvals=0`, `agent_traces=0` after E2E runs |

## Findings (BUG-ID, severity, repro, expected/actual)
None unresolved. (Note in Journey #3: immediate `page.reload()` right after `DELETE /api/v1/tasks/{id}` HTTP `204` caused Playwright's background HUD tracker to note a canceled connection `net::ERR_ABORTED`, while the `DELETE` itself succeeded HTTP `204` and persisted cleanly across reload with `0` HTTP 4xx/5xx responses.)

## Limitations / risk / unresolved items
- **Live external LLM/Telegram soak:** Verified offline deterministic `StubProvider` mode in `T-007` integration & live browser tests; external Gemini/Groq live eval mode (`pytest tests/evals --live`) and real Telegram Bot polling are covered by DEV1 `T-006` / real user keys.
- **Parallel tree note:** `apps/api/tests/evals/**`, `apps/api/app/modules/inbox/guardrail.py`, and `ops/reports/T-006-dev.md` present in `git status` belong to parallel DEV1 `T-006` and were never touched by DEV2.

## Remaining work / next owner
- Independent G4 audit of `T-007` by **Coordinator** and mandatory **Whole-Branch Review (`G5-WBR`)** by standalone **QA/Reviewer**.

## Browser verification (affected UI)
- **Host-verified `BROWSER_HOST_FACTS` (`5166c618-f991-4fce-97a0-3ccdf28b18e2`):**
  - `visited_origins: http://localhost:5173`
  - `blocked_origins: none`
  - `latest_screenshot: C:/Users/huynh/.gemini/antigravity/brain/5e8459d6-d4cd-47c1-9118-dd597fd0da62/browser_evidence/5166c618-f991-4fce-97a0-3ccdf28b18e2/final_step_49.png`
- **All 6 Live E2E Journeys against live `:8000` + PostgreSQL (`0` console errors, `0` unexpected 4xx/5xx errors):**
  1. **Journey #1 (Auth):** Locked session via `Khóa phiên`, tested wrong token (`wrong-token-123` -> HTTP `401` + Vietnamese `role="alert"`), unlocked cleanly with local token (`HTTP 200`).
  2. **Journey #2 (Visual, Brand, Responsive & Standby):** Verified `1440x900` Castle-Slate `240px` sidebar, official castle logo, `Corbenix · by Huynh Gia Han`, zero banned jargon/emojis, Overload banner, expanded `Tài liệu liên quan (2)`, AND `375x812` mobile zero horizontal overflow (`360px/375px <= 375px`) + mobile Menu -> `Trạm tác tử` calm Phase-2 standby.
  3. **Journey #3 (Manual CRUD + Persistence):** Hero Quick-Add created `"Kiểm thử E2E Hành trình 3"` (`POST 201`), pinned (`Đã ghim`, slot `#1`), edited (`PATCH 200`), persisted across `F5`, completed (`Xong hôm nay` incremented), deleted from `Tất cả việc` -> `Đã xong` (`DELETE 204`), persisted removed after `F5`.
  4. **Journey #4 (Live AI Quick Capture + Provenance):** Submitted multi-clause capture with URL via `/api/v1/inbox/capture` (`HTTP 200`), opened `Xem tin nhắn gốc` verifying verbatim raw text, verified `Mới từ hộp thư` badge in `Tất cả việc`.
  5. **Journey #5 (Live HITL Approvals):** Approved seeded reschedule proposal (`POST /api/v1/approvals/{id}/resolve` HTTP `200`, badge cleared), triggered new delete proposal (`Xóa việc Mua quà sinh nhật...`), rejected via `Từ chối` (`HTTP 200`), confirmed target task remained intact after `F5`.
  6. **Journey #6 (`Thống kê` & `Tóm tắt ngày`):** Verified `54` real traces, `stub-hash-768`/`stub-rules-v1` cost breakdown vs `$5.00` budget in `Thống kê`, plus plain-Vietnamese `Buổi sáng (08:00)` & `Buổi tối (21:30)` text in `Tóm tắt ngày` (`"3 việc ưu tiên hôm nay"`, `"Tổng quan 4 mảng"`, `"Chờ duyệt"`, zero jargon).
  - Visually inspected `final_step_49.png` (and intermediate screenshots across Journeys #2, #4, #5, #6) via `read_file`.
