

---
### [2026-12-06 12:22 +07:00] Coordinator → Dev2 (`ASSIGNMENT` — `T-013` rev 1, lease_gen 1)
- **Task card:** `ops/tasks/T-013.md`
- **Scope:** `apps/web/**`, `ops/reports/T-013-dev.md`
- **Summary:** Wave 6 Frontend (Contract v1.3): Compact `CardDetailModal` (`Xóa` / `Đóng` / `Lưu` inline with `Đánh dấu quan trọng`), minimal `AuthGate` (`Personal AI Agent`), equal-sized right bookmark tabs + Voice-to-Text (`Giọng nói`) & Enter-to-submit in `Nhập nhanh`, unified 1-card `Trợ lý AI` (`Mô hình & API`, `Hành vi & Lịch`, `Kết nối & Công cụ` with Telegram quick config + tools, `Kiểm tra nhanh`), `Giám sát` AI surfaces overview (expand on click), and decluttered 3-day `Bảng tin`.
- **Execution:** Please ACK, implement against Contract v1.3, run `typecheck`/`lint`/`vitest`/`build`, rebuild `corbenix-web`, run live browser E2E once `T-012` API is up (`GET /api/v1/telemetry/ai-surfaces` returns `200`), write `ops/reports/T-013-dev.md`, and message Coordinator when done.
