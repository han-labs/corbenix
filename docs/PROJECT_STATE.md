# Project State

- Phase: IMPLEMENTING (Gate G3 — Wave 0 `T-001` DONE; Parallel Wave 1 `T-002` DEV1 || `T-005` DEV2 ASSIGNED)
- Implementation authorized: Yes (PO approved 2026-12-05T16:41+07:00)
- SRS / brief received: Yes (`inputs/srs/corbenix_srs_v1.0.md`, v1.0 Baseline Specification, received 2026-12-05)
- Stack confirmed: Yes (PO A1 + A6 confirmed SRS §3.1 stack in `inputs/TECH_STACK.md`)
- Plan revision: 2 (Parallel Wave Architecture + REQ-019 Authorship/Brand Protection; Contract version: `1.0`)
- Communication mode: NATIVE_VERIFIED (all 3 standalone chats awake & exchanging native `send_message` + durable mailbox automatically)
- Active feature / milestone: `PHASE-1-CORE` — Parallel Wave 1 (`T-002` Backend Domain Core || `T-005` Medieval-Vintage PWA Dashboard)
- Deadline / time budget: TBD
- Coordinator conversation: `39d038bd-0be2-4b67-b399-ef97c4f9640b` (Gemini 4 Neon (High))
- DEV1 / DEV2 / QA: Standalone chats (`ops/SESSIONS.md`) — all 3 LIVE & auto-waking (`Dev1` `bce67950-...`, `Dev2` `5e8459d6-...`, `Reviewer` `bf30525b-...`).
- Native delegation / browser capability: `ui-ux-pro-max` installed locally; official logo at `assets/logo-corbenix-official.jpg` & `apps/web/public/`; Docker Compose healthy at 121 MiB total RSS; live browser verified by both DEV2 and QA.
- Stack / run commands / URLs: `http://localhost:8000/api/v1/health` (API), `http://localhost:5173/` (Web PWA); `docker compose exec -T api pytest ...`; `npm --prefix apps/web run typecheck|lint|test|build`.
- Feature base / head / branch:
  - Remote `origin`: `https://github.com/han-labs/corbenix.git` (`main` pushed at `fd8b50591483f236347dab2608cc18329ad459b4`)
  - Immutable `BASE_SHA` (`main`): `fd8b50591483f236347dab2608cc18329ad459b4`
  - Active feature branch: `feat/phase1-corbenix-core` (Wave 0 `T-001` committed cleanly)
- Whole branch review: NOT_RUN
- Last update: 2026-12-05T17:52+07:00 (2026-12-05T10:52Z)

## Active assignments and open decisions
| Task / decision | Owner | Status | Scope / blocker / next action |
|---|---|---|---|
| `T-001` Wave 0 Monorepo Bootstrap, Docker Compose, DB Schema & Router Stubs | DEV2 -> QA | DONE | Independent QA verdict `PASS` (`ops/reports/T-001-review.md`, 8/8 pytest, 121.04 MiB RSS, live browser PASS). Committed cleanly on `feat/phase1-corbenix-core`. |
| `T-002` Wave 1 Backend Domain Core (`apps/api/**`, rev 2, lease gen 1) | DEV1 (`bce67950-0c3e-4f68-9e08-826004f1ea6d`) | ASSIGNED | 100% parallel with `T-005` (zero file overlap). Awaiting DEV1 ACK -> implementation & self-test -> `ops/reports/T-002-dev.md`. |
| `T-005` Wave 1 Medieval-Vintage PWA Dashboard (`apps/web/**`, rev 2, lease gen 1) | DEV2 (`5e8459d6-d4cd-47c1-9118-dd597fd0da62`) | ASSIGNED | 100% parallel with `T-002` (zero file overlap). Includes `ADV-T001-01` Workbox denylist fix. Awaiting DEV2 ACK -> implementation & self-test -> `ops/reports/T-005-dev.md`. |

## Improvement rhythms
| Rhythm | Last actual review date / period | Findings / next action | Next due |
|---|---|---|---|
| Daily startup check | 2026-12-05 | Wave 0 `T-001` passed independent QA and marked DONE; Parallel Wave 1 (`T-002` DEV1 || `T-005` DEV2) launched cleanly with zero overlapping scopes. | 2026-12-06 |
| Weekly retrospective | Not run | None | After first working week |
| Monthly review | Not run | None | After first working month / next relevant month boundary |

Coordinator updates at phase changes and task completion. Check due rhythms at session start; record actual dates and gaps. No automatic trigger from this file. Read before resuming.

## Next action
Collect `ACK` and `REVIEW_READY` from DEV1 (`T-002`) and DEV2 (`T-005`), route each independently to standalone Reviewer (`bf30525b-f8fe-4b1b-a152-33bddb5ef743`), then launch Parallel Wave 2 (`T-004` DEV1 || `T-003` DEV2).
