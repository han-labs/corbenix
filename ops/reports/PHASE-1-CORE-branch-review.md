# Whole-Feature / Whole-Branch Review — PHASE-1-CORE (`G5-WBR`) — QA / Reviewer
- Plan revision / contract version: `3` / `1.0`
- Lease generation / reviewer ID: `1` / `bf30525b-f8fe-4b1b-a152-33bddb5ef743`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / baseline / integrated head:
  - Workspace: `c:/Users/huynh/Study/Ideas Project/corbenix`
  - Branch: `feat/phase1-corbenix-core`
  - Immutable `BASE_SHA` (`main`): `fd8b50591483f236347dab2608cc18329ad459b4`
  - Integrated `HEAD_SHA`: `ebe00dc6839575fd807d7e2362434734567ad89d`
  - Working tree before QA report writes: clean except untracked QA assignment `ops/messages/qa/20261205T134900Z-coordinator-g5-wbr-assign.md` (zero uncommitted source edits; zero secrets tracked).
- Environment & URLs: Local Docker Compose (`corbenix-postgres` `pgvector/pgvector:pg16`, `corbenix-api` `http://localhost:8000`, `corbenix-web` `http://localhost:5173`)
- Verdict: **PASS**

---

## 1. Whole-Feature Scope & Cumulative Diff Audit (`fd8b505..ebe00dc`)
- **Cumulative diff stats:** `193 files changed, 28342 insertions(+), 57 deletions(-)` across Wave 0 (`9d9cb6d`), Wave 1 (`f665515`), Wave 2 (`9af9d33`, `7c8dae2`), and Wave 3 (`ebe00dc`).
- **Cross-module & contract verification:**
  - **Contract v1.0 parity:** Verified `apps/web/src/types/corbenix.ts` & `apps/web/src/api/client.ts` against FastAPI routers/schemas in `apps/api/app/modules/{planning,memory,inbox,approvals,telemetry,watchdog}/{router,schemas}.py` and `main.py` (`/api/v1/health`).
  - **Module boundary discipline (`INV-5`):** Verified via AST test (`test_module_boundaries.py`) + direct code inspection (`core_routers.py`, `agent_routers.py`, `inbox/repository.py`, `approvals/service.py`) that business modules do not import another module's `models.py` or `repository.py` and `core/` does not import `app.modules.*`.
  - **Migrations & LangGraph dual-driver isolation:** `alembic/env.py` filters LangGraph `checkpoint*` tables via `include_object`; `0001_initial_schema.py` creates `vector` + `unaccent`, `IMMUTABLE` `corbenix_unaccent`, FTS triggers on `tasks` and `context_items`, 768-d HNSW indexes, partial unique index `uq_pending_approvals_active_thread` (`WHERE status IN ('pending', 'resolving')`), and `user_id` UUID on all 7 business tables. `alembic check` exited `0` (`No new upgrade operations detected.`).
  - **Zero-Drop & Guardrail:** `InboxService.capture` commits `inbox_raw` in an isolated `pre_session` before any STT/Vision/LLM call; `InboxGraph` runs deterministic anchor checks (`guardrail.py`), max-1 `repair` retry, and fail-open `_node_fallback_raw` creating raw-backed `inbox_unreviewed=true` tasks.
  - **HITL durability & concurrency:** `InboxGraph` separates `_node_prepare_hitl_approval` from side-effect-free `_node_await_hitl_approval` before `interrupt()`; `ApprovalService.resolve_approval` atomically claims `pending -> resolving` (checking `expires_at > now`) and commits before resuming `AsyncPostgresSaver`, reverting on error and rejecting duplicate/expired taps with `409 Conflict` / `410 Gone`.
  - **Security & Injection Defense:** All routes except `/api/v1/health` enforce `require_bearer_auth` (`hmac.compare_digest`, empty token rejected); Telegram adapter uses `hmac.compare_digest` on `TELEGRAM_ALLOWED_USER_ID` (`is_allowed_telegram_user`); `GET /api/v1/inbox/{raw_id}/media` blocks traversal (`..`, `/`, `\`, `\x00`, drive colons, `is_relative_to(root)`) and `RawProvenanceDrawer` loads images via authenticated `fetch()` -> Blob URL with cleanup on unmount; `PromptTemplate._fence_safe` neutralizes `<`/`>` and `detect_prompt_injection` blocks mutations on `telegram_forward` and injection phrases.
  - **Authorship, Copyright & Brand Protection (`REQ-019`):** Verified `LICENSE` (Apache 2.0), `NOTICE` (Copyright 2026 Huynh Gia Han, Apache 2.0 Section 4(d) attribution notice + Section 6 reservation of **Corbenix** name and castle logo assets), `README.md`, `apps/api/pyproject.toml`, `apps/web/package.json`, `apps/web/public/logo-corbenix-official.jpg`, and Web UI footer `"Corbenix · by Huynh Gia Han"`.
  - **UX & Plain-Vietnamese Check (`L-003`):** Verified `Sidebar.tsx`, `TodayView.tsx`, `AllTasksView.tsx`, `ApprovalsView.tsx`, `AgentsStationView.tsx`, `TelemetryView.tsx`, `AuthGate.tsx`, and `RhythmPreviewModal.tsx`: Castle-Slate `#3A3A44` sidebar + Warm Parchment workspace, `0` occurrences of banned engineering jargon (`Watchdog`, `Telemetry`, `Tier 1`, `Tier 2`, `HITL`, `Raw Provenance`, `CORBENIX_API_TOKEN`) in rendered UI copy, and honest Phase-2 standby in `Trạm tác tử`.

---

## 2. Requirements & Feature Acceptance Mapping
| REQ / AC | Status | Independent Evidence |
|---|---|---|
| `REQ-001`, `REQ-002`, `REQ-017` | PASS | `docker compose ps` (3 healthy services), `alembic check` exit 0, `docker stats` combined RSS `173.08 MiB` (~0.169 GB <= 1.2 GB), `test_module_boundaries.py` 4 passed |
| `REQ-003`–`REQ-006`, `AC-F1.1-01`..`04` | PASS | `test_inbox_hitl_telegram.py` (6 integration tests passed), 36-sample eval 100% Zero-Drop Recall, Browser Journey 4 (`POST /api/v1/inbox/capture` + `Xem tin nhắn gốc` verbatim `inbox_raw`) |
| `REQ-007`–`REQ-010`, `AC-F1.2-01`..`03` | PASS | `test_planning_memory_telemetry.py` + `test_api_and_scheduler.py` passed, Browser Journeys 2, 3, 6 (`3 việc ưu tiên hôm nay`, 4 areas, overload alert, Context Pack, `Tóm tắt ngày`) |
| `REQ-011`, `AC-F1.3-01` | PASS | `test_hitl_interrupt_restart_resume_atomic_idempotency_and_expiry` + real host `.\scripts\verify_restart_hitl.ps1` (PASS across `docker compose restart api` + HTTP `409` duplicate rejection) + Browser Journey 5 |
| `REQ-012`–`REQ-014`, `AC-F1.3-02` | PASS | YAML Prompt Registry + AST scan (zero hardcoded prompts), `hmac.compare_digest` Bearer auth `401`/`200`, 100% Injection Defense Rate in evals, Browser Journeys 1 & 6 (`Thống kê` 46 traces / `$5` budget bar) |
| `REQ-015`, `AC-UI-01`, `AC-UI-02` | PASS | `npm run typecheck/lint/test/build` all exit 0; independent live Browser E2E Journeys #1–#6 PASS (`0` console errors, `0` unexpected 4xx/5xx, `0` horizontal overflow at `1440x900` & `375x812`) |
| `REQ-016`, `AC-F1.3-03` | PASS (offline) / `NOT_RUN` (`--live`) | `pytest tests/evals` 36 VN samples: **100.00%** Zero-Drop Recall, Extraction Accuracy, HITL Accuracy, Injection Defense; p50 `102.7ms`, p95 `282.7ms`, `$0.3822/mo` Gemini-equiv projection. `--live` skipped cleanly (`Missing GEMINI_API_KEY`) |
| `REQ-018` | PASS (mock/stub) / `NOT_RUN` (live keys) | `StubProvider` zero-cost offline default verified; Gemini/Groq/OpenRouter verified via `httpx.MockTransport` |
| `REQ-019` | PASS | Apache 2.0 `LICENSE`, `NOTICE`, `README.md`, `pyproject.toml`, `package.json`, official castle logo preserved, UI footer `Corbenix · by Huynh Gia Han` visually verified |

---

## 3. Independently Executed Commands & Results
| Command | Environment | Exit code | Result | Evidence / Outcome |
|---|---|---|---|---|
| `git rev-parse main HEAD`, `git log --oneline fd8b505..HEAD`, `git diff --stat fd8b505..ebe00dc`, `git status -uall --short`, `git ls-files` | Host Windows | 0 | PASS | Verified `BASE_SHA` `fd8b505`, `HEAD_SHA` `ebe00dc`, 193 changed files, zero tracked secrets |
| `Select-String` banned-jargon scan on `apps/web/src/**/*.tsx` | Host Windows | 0 | PASS | Zero banned jargon strings in rendered UI components |
| `docker compose exec -T api alembic current` & `alembic check` | Docker `corbenix-api` | 0 / 0 | PASS | `0001_initial_schema (head)`, `No new upgrade operations detected.` |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -v -s` | Docker `corbenix-api` + live Postgres | 0 | PASS | **`74 passed, 1 skipped` in 13.71s**; 36-sample eval 100% Recall/Accuracy/HITL/Injection, p50 `102.7 ms`, p95 `282.7 ms`, `$0.3822/$5.00` |
| `docker compose exec -T api pytest tests/evals --live -v -s` | Docker `corbenix-api` | 0 | PASS (skip honest) | **`3 passed, 1 skipped` (`4.80s`)** — printed `LIVE_SKIPPED: Missing GEMINI_API_KEY... live evaluation NOT_RUN` |
| `npm --prefix apps/web run typecheck` | Host Node | 0 | PASS | Clean TS check (`tsconfig.json` & `tsconfig.node.json`) |
| `npm --prefix apps/web run lint` | Host Node | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` clean |
| `npm --prefix apps/web run test` | Host Node | 0 | PASS | Vitest `1 file, 3 tests passed` (`6.68s`) |
| `npm --prefix apps/web run build` | Host Node | 0 | PASS | Vite + Workbox PWA bundle (`5.19s`) |
| `.\scripts\verify_restart_hitl.ps1` | Host PowerShell + Docker | 0 | PASS | Real `docker compose restart api`; approval `054ef55a-...` survived, mutated `due_at` once, duplicate rejected `HTTP 409`, cleaned up |
| `docker stats --no-stream corbenix-postgres corbenix-api corbenix-web` | Host Docker Engine | 0 | PASS | `53.69 MiB + 101.2 MiB + 18.19 MiB` = **`173.08 MiB` (~0.169 GB <= 1.2 GB)** |
| `python scripts/seed_demo.py --reset` (pre-E2E & post-E2E restore) | Host Python -> Docker API/Postgres | 0 | PASS | Restored clean demo baseline: `7` open tasks, `1` overload day, `1` pending approval |

---

## 4. Independent Live Browser E2E Verification (`http://localhost:5173`)
- **Host-verified `BROWSER_HOST_FACTS` (`722d010f-ca06-4c04-aafc-5ddcb05a3370`):**
  - `visited_origins`: `http://localhost:5173`
  - `blocked_origins`: `none`
  - `latest_screenshot`: `C:/Users/huynh/.gemini/antigravity/brain/bf30525b-f8fe-4b1b-a152-33bddb5ef743/browser_evidence/722d010f-ca06-4c04-aafc-5ddcb05a3370/final_step_34.png`
- **Journeys #1–#6 Executed & Verified:**
  1. **AuthGate:** Verified official logo, `"Sẵn sàng hoạt động"`, footer `"Corbenix · by Huynh Gia Han"`, wrong token `wrong-token-qa` -> API `401` + `role="alert"`, valid token `change-me-local-dev-token` -> `GET /api/v1/dashboard` `200`.
  2. **Theme, Banned Jargon & Responsive Overflow:** Verified Castle-Slate sidebar, 5 Vietnamese nav items, `Tài liệu liên quan` expansion, `0` banned jargon strings across all 5 views + modal, `0` horizontal overflow at `1440x900` and `375x812`.
  3. **Hero Quick-Add, Pin, Edit, Reload Persistence, Complete & Delete:** Created task (`POST /api/v1/tasks` `201`), pinned (`PATCH` `200`), edited (`PATCH` `200`), reloaded (`F5`) and confirmed persistence from Postgres, marked complete (`PATCH` `200`), deleted (`DELETE` `204`), reloaded and confirmed permanent deletion.
  4. **AI Quick Capture & Provenance:** Captured Vietnamese text + URL (`POST /api/v1/inbox/capture` `200`), opened `"Xem tin nhắn gốc"` (`GET /api/v1/inbox/{raw_id}` `200`) showing verbatim raw text.
  5. **HITL Approval & Reload Persistence:** Approved pending reschedule in `"Chờ duyệt"` (`POST /api/v1/approvals/{id}/resolve` `200`), reloaded page and confirmed empty state + cleared badge persisted.
  6. **Stats, Agents Station & Daily Rhythm:** Verified `"Thống kê"` (`/telemetry/summary` & `/traces` `200`, `46` traces, `$5` bar), `"Trạm tác tử"` honest Phase-2 standby, and `"Tóm tắt ngày"` (`GET /api/v1/rhythm/preview` `200` for Morning `08:00` and Evening `21:30`).
- **Diagnostics:** `0` console errors; `0` unexpected 4xx/5xx responses; visually inspected `final_step_34.png` via `read_file`.

---

## 5. Findings (Non-Blocking) & Honest `NOT_RUN` Limitations
No unresolved Critical or High defects were found.

1. **WBR-01 (`medium` — defense-in-depth `source_url` scheme validation):**
   - **Location:** `apps/api/app/modules/memory/schemas.py:17` (`ContextItemCreateRequest.source_url`), `apps/api/app/modules/inbox/schemas.py:89` (`ExtractedContextItem.source_url`), `apps/web/src/components/TodayView.tsx:613`, `apps/web/src/components/AllTasksView.tsx:446`.
   - **Observation:** While `ContextItemModal.tsx:64` validates `^https?://` on UI creation and `guardrail.py:22` only extracts `https?://` URLs, the server Pydantic schemas accept any string (`javascript:...`, `data:...`) and the anchor tags render `href={ctx.source_url}` without protocol filtering.
   - **Recommendation:** Add an `http://` / `https://` scheme validator on `source_url` in `ContextItemCreateRequest` and `ExtractedContextItem` (and sanitize in Web UI anchor rendering) in a follow-up hardening polish.
2. **WBR-02 (`low` — static placeholder for unpopulated `first_step` in `TodayView`):**
   - **Location:** `apps/web/src/components/TodayView.tsx:559-560`.
   - **Observation:** Manually created tasks without `first_step` display a static placeholder suggestion; Contract v1.0 does not include a UI button calling `PlanningService.generate_first_step` on demand.
3. **`NOT_RUN` Disclosures:**
   - **Live external LLM / Groq Whisper / Gemini multimodal / Telegram polling:** `NOT_RUN` (no live API keys or Telegram bot token configured in `.env`; `GeminiProvider.similarity_floor = 0.5` remains uncalibrated against live embeddings).
   - **Python static lint/typecheck (`ruff` / `mypy`):** `NOT_RUN` (not installed in `corbenix-api` image).
   - **Tailscale iPhone HTTPS & 2-week live operational soak:** Deferred post-Phase 1 per `docs/SPEC.md` §1 (PO A1 & A6).

---

## 6. Post-Review Environment State & Handover
- Postgres has been cleanly re-seeded via `python scripts/seed_demo.py --reset` (`7` open tasks, `1` overload day, `1` pending `Chờ duyệt` approval) and Docker Compose (`:5173`, `:8000`, `:5432`) remains up and healthy for PO demo.
- QA performed zero source code edits and executed no `git merge` or `git push`.
- **Whole-Branch Verdict: PASS** — ready for Coordinator G6 Handover (`DELIVERED`).
