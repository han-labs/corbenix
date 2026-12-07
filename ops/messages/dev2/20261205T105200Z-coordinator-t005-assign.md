# Message
- id: 20261205T105200Z-coordinator-t005-assign
- type: ASSIGN
- from: COORDINATOR
- to: DEV2
- created_at_utc: 2026-12-05T10:52:00Z
- task: T-005
- plan_revision: 2
- lease_generation: 1
- actual_worker_id: 5e8459d6-d4cd-47c1-9118-dd597fd0da62
- reply_to: none
- correlation_id: assign-t005-gen1
- delivery: NATIVE_SENT

## Summary / action requested
Wave 0 (`T-001`) passed independent QA (`ops/reports/T-001-review.md`) and is marked **DONE**!
You are assigned **T-005 (Wave 1 Medieval-Vintage Illuminated Ledger PWA Dashboard)** — running **100% in parallel** with DEV1 (`T-002` strictly inside `apps/api/**`).

1. Read `ops/tasks/T-005.md`, `docs/SPEC.md` (§3 API Contracts v1.0 & §4 UI/UX Design Specification), and `.agents/skills/ui-ux-pro-max/SKILL.md`.
2. Send an immediate **ACK** (`task: T-005`, `plan_revision: 2`, `lease_generation: 1`, `correlation_id: assign-t005-gen1`) before editing files.
3. Implement strictly within `T-005`'s Allowed paths (`apps/web/src/**`, `apps/web/index.html`, `apps/web/tailwind.config.*`, `apps/web/vite.config.ts` — NEVER touch `apps/api/**` or `docker-compose.yml`!):
   - Apply `ADV-T001-01` in `apps/web/vite.config.ts`: add `workbox.navigateFallbackDenylist: [/^\/api/, /^\/manifest\.webmanifest$/]`.
   - Build the uncluttered, harmonious **Illuminated Ledger** medieval-vintage light UI (`#F6F1E7` vellum canvas, `#FFFDF8` ivory cards, `#EFE8D8` inset, `#D8D1C5` aged stone borders, `#23232A` iron-gall ink, `#45454E` Castle Slate brand accent harmonized with official logo `/logo-corbenix-official.jpg` & `/corbenix-castle-mark.png`, semantic accents `#9B2C2C`/`#9A6700`/`#22664D` always paired with Lucide SVG icons + labels, zero emoji icons, `Newsreader` + `Inter` + `JetBrains Mono` tabular numbers, dignified subtle footer `Corbenix · by Huynh Gia Han`).
   - Build complete typed Contract v1.0 API client + TanStack Query hooks (with Bearer token Auth Gate + clean error/loading/empty states) and full 4-zone Control Dashboard + Telemetry tab:
     - **Zone 1 (Trạm giám sát tác tử):** Honest Phase-2 standby banner (zero fake live sessions).
     - **Zone 2 (Tầng 1 — Bàn làm việc hôm nay):** Max 3 rich cards (+ `+N more` overflow chip if >3), 2–5 min `first_step`, expandable Context Pack with source links, pin/star/complete/raw-source actions.
     - **Zone 3 (Cảnh báo & Nhịp hạn):** Overload days (>=3/day), stale tasks (>5d), today's progress & Daily Rhythm preview button.
     - **Zone 4 (Tầng 2 — Toàn cảnh 100% + HITL):** 4 fixed Vietnamese life areas (*Công việc, Học tập, Dự án cá nhân, Đời sống*) with accurate counters, manual Create/Edit/Pin/Star/Complete/Delete (light confirmation modal on delete), Quick Capture bar (`POST /api/v1/inbox/capture`), immutable `inbox_raw` provenance drawer (with authenticated `fetch()` -> `URL.createObjectURL(blob)` image viewer revoking object URLs on unmount), and HITL Pending Approvals approve/reject cards.
     - **Telemetry Tab:** Traces table (`trace_id`, graph/node, prompt version, latency), monthly USD cost vs \$5 budget bar.
   - Respect full `ui-ux-pro-max` checklist: `cursor-pointer`, smooth 150–250ms transitions without layout-shifting scale, keyboard focus rings, `role="alert"`, `aria-label` on icon buttons, `prefers-reduced-motion`, zero horizontal scroll at `375px`.
4. Self-test with `npm --prefix apps/web run lint && typecheck && test && build`, rebuild/verify live browser at `1440px` & `375px` (note: Wave 2 API endpoints aren't live yet, so test Auth Gate, clean API-error/empty states, responsive layout, component tests with mocked API responses in Vitest; full live API CRUD/HITL E2E runs in `T-007`), write `ops/reports/T-005-dev.md`, and send `REVIEW_READY` natively + mailbox to Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`).

## References / evidence
- `ops/tasks/T-005.md`
- `docs/SPEC.md` (§3, §4)
- `.agents/skills/ui-ux-pro-max/SKILL.md`
- `ops/reports/T-001-review.md`

## Blockers / next step / ACK requested
Immediate `ACK` (`correlation_id: assign-t005-gen1`), then implement & self-test `T-005` and send `REVIEW_READY`.
