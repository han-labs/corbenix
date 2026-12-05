# Message
- id: 20261205T141300Z-coordinator-t009-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV2
- created_at_utc: 2026-12-05T14:13:00Z
- task: T-009
- plan_revision: 4
- lease_generation: 1
- actual_worker_id: 5e8459d6-d4cd-47c1-9118-dd597fd0da62
- reply_to: none
- correlation_id: assign-t009-gen1
- delivery: NATIVE_SENT

## Summary / action requested
PO reviewed the live Phase 1 app and provided 2 crystal-clear visual reference images (retro-parchment medieval codex tones + cozy deep-forest sidebar & scenic lakeside-castle banner layout — NO cute animals, 100% Corbenic Castle!) and a 4-tab unified Trello + Agent Config UX upgrade!
You are assigned **T-009 (Wave 4 Frontend — Corbenic Retro-Parchment Theme, Unified Trello Personal Board, Agent Config Center, Streamlined Monitor & X Tech Digest Preview)** strictly inside `apps/web/**` (100% parallel & disjoint from DEV1 `T-008` in `apps/api/**`; skip Reviewer chat this round — PO reviews directly after thorough self-testing!).

1. Read `ops/tasks/T-009.md` AND inspect the 2 freshly generated watercolor Corbenic Castle assets already placed in `apps/web/public/`:
   - `/corbenic-banner.jpg` (wide sunlit lakeside Corbenic Castle banner fading into `#EFE6D2` parchment on the left — for the top header banner!)
   - `/corbenic-keep-vignette.jpg` (cozy watercolor Corbenic Keep tower + lantern + parchment scroll — for the bottom sidebar card!)
   - Plus existing official `/logo-corbenix-official.jpg` & `/corbenix-castle-mark.png`.
2. Send an immediate `ACK` (`task: T-009`, `plan_revision: 4`, `lease_generation: 1`, `correlation_id: assign-t009-gen1`) before editing files.
3. Implement strictly inside `apps/web/src/**`, `apps/web/index.html`, `apps/web/tailwind.config.ts`:
   - **Visual & Typography discipline:** Retro parchment `#EFE6D2` canvas, `#FAF6EC` soft cream vellum cards with `1.5px solid #C9B99B` vintage borders, deep forest-moss sidebar `#334633` with warm cream active pill `#FAF6EC`, top `/corbenic-banner.jpg`, bottom sidebar `/corbenic-keep-vignette.jpg` + `"Corbenix · by Huynh Gia Han"`. Unified airy typography: `Newsreader` ONLY for page/column titles, `Inter` for ALL body/buttons/labels, and `Inter tabular-nums` for ALL numbers (counts, dates, prices, tokens — NO jarring font switches!).
   - **Exact 4 Sidebar Tabs:**
     1. **`Bảng việc`** (Unified Trello Personal Board): Top Brain-Dump AI text box (`POST /api/v1/inbox/capture`), inline `Chờ duyệt` banner ONLY when `pending_approvals.length > 0` (with 1-click `Duyệt`/`Từ chối`), filter bar (4 life areas + search + conditional overload/stale warning), **4 draggable Trello columns** (`Ưu tiên hôm nay`, `Cần làm`, `Đang làm`, `Đã xong`) supporting HTML5 Drag-and-Drop + quick move + direct inline `+ Thêm thẻ` at bottom of each column + fast inline title edit + lightweight Card Detail modal (with `WBR-01` safe `http(s)://` check on `Tài liệu liên quan` links, `Xem tin nhắn gốc`, delete confirm, and `WBR-02` clean omission of placeholder when `first_step` is null!), plus toggleable compact corner **`Tin nhanh`** widget (persisted in `localStorage`).
     2. **`Trợ lý AI`** (`GET/PUT /api/v1/agent-config`, `POST /api/v1/agent-config/test-connection`): Full Primary LLM Provider/Model/Base URL/masked API Key + Test Connection + ordered Backup Failover Providers (add/remove/reorder/toggle/key) + STT/Embedding + Temperature/Timeout/Retries/Style/Language/HITL/Auto-Capture/Overload/Schedule/Budget/Custom Persona Instructions!
     3. **`Giám sát`**: Streamlined AI Usage & Budget Monitor — **REMOVE total token sum KPI**, show clean Budget/Projected Cost/Calls & Avg Latency KPIs + per-record table showing `Token vào / ra` (`tokens_in / tokens_out`) cleanly!
     4. **`Bảng tin`**: Calm Phase 3 Tech Digest preview focused on configuring **X (Twitter) handles** + RSS/blog whitelist, 12:30 schedule, drama filter & citation toggle (`localStorage`), plus honest Phase-3 preview cards.
4. Self-test thoroughly (`npm --prefix apps/web run typecheck && lint && test && build`, rebuild `corbenix-web`, and once `T-008` is live or after `T-008` lands run full live `1440x900` browser E2E across all 4 tabs including Trello drag-and-drop reload persistence & visual screenshot inspection!), write `ops/reports/T-009-dev.md`, and send `REVIEW_READY`!

## References / evidence
- `ops/tasks/T-009.md` (Contract v1.1)
- `ops/tasks/T-008.md` (exact backend schema)
- `apps/web/public/corbenic-banner.jpg` & `apps/web/public/corbenic-keep-vignette.jpg`

## Blockers / next step / ACK requested
Immediate `ACK` (`assign-t009-gen1`), implement & thoroughly self-test `T-009`, then send `REVIEW_READY`.
