# Message
- id: 20261205T121900Z-coordinator-t005b-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV2
- created_at_utc: 2026-12-05T12:19:00Z
- task: T-005B
- plan_revision: 3
- lease_generation: 1
- actual_worker_id: 5e8459d6-d4cd-47c1-9118-dd597fd0da62
- reply_to: none
- correlation_id: assign-t005b-gen1
- delivery: NATIVE_SENT

## Summary / action requested
PO just tested the live app at `http://localhost:5173` and gave crystal-clear UX feedback (`L-003`). You are assigned **T-005B (PO UX Overhaul — Calm Desktop-First Medieval–Vintage Sidebar Dashboard)** strictly inside `apps/web/**` (100% parallel & disjoint from `T-004` in `apps/api/**`).

Read `ops/tasks/T-005B.md` and updated `docs/SPEC.md` §4 carefully! Key mission:
- Transform the UI from a cramped 4-box engineering console into a **calm, spacious, unmistakably Medieval–Vintage personal assistant dashboard** (desktop-first `1280px–1440px`):
  - **Left Castle-Slate Sidebar (`240px`, `#3A3A44`)** harmonized with the official Corbenix logo at top + subtle antique gold accents (`#C49B55`) + 5 crisp plain-Vietnamese nav items: **`Hôm nay`**, **`Tất cả việc`**, **`Chờ duyệt`** (badge only when >0), **`Trạm tác tử`** (replaces "Watchdog"!), **`Thống kê`** (replaces "Telemetry"!) + subtle footer `Corbenix · by Huynh Gia Han`.
  - **100% plain natural Vietnamese copy** — ZERO jargon (`Watchdog`, `Tier 1`, `Tier 2`, `HITL`, `Telemetry`, `Raw Provenance`, `Rhythm Preview`, `Context Pack` all replaced with friendly Vietnamese labels).
  - **Effortless 1-line Quick-Add bar** right at the top of `Hôm nay` (type task + area/due/important + Enter -> instant add!), conditional alert strip (ONLY shown when alerts exist), spacious `3 việc ưu tiên hôm nay` cards (`16px` readable titles, `Gợi ý bước đầu (2–5 phút)`, clear labeled action buttons, zero tiny 10–11px text), and 4 clickable `Tổng quan 4 mảng` cards at the bottom jumping into filtered `Tất cả việc`.
  - Rebuild `corbenix-web`, run `typecheck`/`lint`/`test`/`build`, verify live in browser at `1440x900` against live `:8000` (clean disposable test rows or leave clean), inspect screenshots visually so you can vouch that it genuinely looks calm, medieval-vintage, and effortless!

## References / evidence
- `ops/tasks/T-005B.md`
- `docs/SPEC.md` (§4 rev 3)
- `docs/LESSONS_LEARNED.md` (`L-003`)

## Blockers / next step / ACK requested
Immediate `ACK` (`correlation_id: assign-t005b-gen1`), then implement & verify `T-005B` thoroughly and send `REVIEW_READY` + `ops/reports/T-005B-dev.md`.
