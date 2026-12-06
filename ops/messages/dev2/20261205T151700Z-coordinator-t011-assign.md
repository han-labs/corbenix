# Message
- id: 20261205T151700Z-coordinator-t011-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV2
- created_at_utc: 2026-12-05T15:17:00Z
- task: T-011
- plan_revision: 5
- lease_generation: 1
- actual_worker_id: 5e8459d6-d4cd-47c1-9118-dd597fd0da62
- reply_to: none
- correlation_id: assign-t011-gen1
- delivery: NATIVE_SENT

## Summary / action requested
PO reviewed Wave 4 live (loved the Retro-Parchment + Corbenic banner aesthetic!) and gave surgical layout/ergonomics refinements for **Wave 5 (`T-011` DEV2 || `T-010` DEV1, Contract v1.2, skipping Reviewer chat)**.
You are assigned **T-011 (Wave 5 Frontend)** strictly inside `apps/web/**` (ZERO overlap with DEV1 `T-010` in `apps/api/**`).

Read `ops/tasks/T-011.md` and `ops/tasks/T-010.md` (Contract v1.2) carefully! Every detail matters:
- Sidebar: remove bottom castle vignette image completely; exact 4-tab order: `1. Bảng việc` → `2. Trợ lý AI` → `3. Bảng tin` → `4. Giám sát`.
- `Bảng việc`: move 4-column Trello board right to the top; move Quick Capture & Pending Approvals into **2 Right-Edge Book-Bookmark Tabs** (`Nhập nhanh` top, `Chờ duyệt` directly below with badge) opening clean slide-over right drawers; remove `Gợi ý bước đầu (2–5 phút)`, `"Chạm để mở"`, `"Các đề xuất chỉnh sửa hoặc xóa việc cũ..."`, `"Xả nhanh khi rối"`, and `"Xem trước bảng tin công nghệ"`; `Tin nhanh` widget shows 1–2 core non-clickbait items from `GET /api/v1/digest` and clicks straight into the in-app **Digest Reader Modal**!
- `Trợ lý AI`: ONE single cohesive card with inner sub-tabs (`Mô hình chính`, `Dự phòng`, `Hành vi & Lịch`, `Kiểm tra nhanh` with `/test-connection` + `/sandbox-test`).
- `Bảng tin` (#3): single compact collapsible config card on top + daily feed below (`GET /api/v1/digest`, latest day default, 7-day date pills, `Đã lưu` filter, `Lưu`/`Đã lưu` bookmark button, click to read cleanly in-app via `DigestReaderModal` + external source link).
- `Giám sát` (#4): compact toggleable stats + **collapsible accordion history table** showing **15 newest records per page** (`GET /api/v1/telemetry/traces/paged?page=...&page_size=15`).

Send immediate `ACK`, implement, verify `typecheck`/`lint`/`vitest`/`build`, rebuild `corbenix-web`, run **live `1440x900` browser E2E** with visual screenshot inspection across all 4 tabs & bookmark drawers, write `ops/reports/T-011-dev.md`, and send `REVIEW_READY`!
