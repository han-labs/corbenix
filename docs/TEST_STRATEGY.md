# Test Strategy — CORBENIX Phase 1 (Confirmed Stack)

- **Contract / Plan Revision:** `1.0` / `1`
- **Core rule:** Use `PASS`, `FAIL`, `NOT_RUN`, or `N/A` with rationale. Unavailable verification is `NOT_RUN`, never `N/A`. No fabricated test results.

## 1. Automated Test Layers

### A. Backend Unit & Integration Tests (`apps/api`, Python 3.12 in Docker)
- **Command:** `docker compose exec -T api pytest tests/unit tests/integration -v`
- **Mandatory coverage:**
  - **Zero-Drop Transaction Boundary:** Verify `inbox_raw` commits in its own transaction *before* LLM call; verify simulated LLM exception preserves `inbox_raw` and triggers fail-open `inbox_unreviewed=true` task.
  - **Lossless Guardrail:** Verify Pydantic v2 validation, URL/date/clause anchor checks, max-1 repair loop, and fail-open fallback.
  - **Deterministic Planning Engine (SQL):** Verify exact Tier-1 ranking (`manual pin` -> `overdue` -> `important & due<=48h` -> `earliest due` -> `important` -> `oldest`), max-3 cap, Tier-2 100% counts across 4 fixed life areas, overload (`>= 3` deadlines on same VN calendar day, including **23:30+07 vs 00:30+07 midnight boundary test**), and stale (`> 5 days`).
  - **Vietnamese Hybrid Search:** Verify `corbenix_unaccent` trigger + `simple` FTS + 768-d `pgvector` HNSW cosine + RRF (`k=60`) + relevance score floor (Vietnamese with/without diacritics, negative test ensuring unrelated notes excluded, embedding dimension mismatch guard).
  - **HITL & Restart Durability:** Verify LangGraph `interrupt()` checkpoints to Postgres (`AsyncPostgresSaver`), resumes cleanly via a **fresh `AsyncPostgresSaver` instance** inside pytest, survives a real **host-shell `docker compose restart api`** test (`scripts/verify_restart_hitl.ps1` in `T-007` & `G5-WBR`), transitions atomically `pending -> resolving -> approved|rejected`, supports multi-interrupt threads via partial unique index, and rejects double-tap & expired (>24h) approvals.
  - **Security, Media Auth & Indirect Prompt Injection:** Verify `TELEGRAM_ALLOWED_USER_ID` rejects unknown users, duplicate Telegram `external_message_id` is idempotently deduplicated, REST & `GET /api/v1/inbox/{raw_id}/media` return `401` without valid Bearer token and block path traversal (`400/403`), and prompt-injection payloads in forwarded text cannot bypass HITL to edit/delete tasks.
  - **Scheduler & Audio Purge:** Verify 08:00 / 21:30 VN briefing payload generation, hourly expiry sweep, and 7-day raw audio file cleanup while keeping transcripts intact.

### B. Automated Agent Evaluation Suite (`apps/api/tests/evals/`)
- **Offline CI command (deterministic rule-based `StubProvider` — NO dataset-ID lookup allowed, zero cost):** `docker compose exec -T api pytest tests/evals -v`
- **On-demand Live Provider command (real Gemini/Groq keys in `.env`):** `docker compose exec -T api pytest tests/evals --live -v`
- **Golden Dataset:** >= 30 realistic Vietnamese capture samples (multi-area mixtures, relative deadlines, URLs, IT terms, prompt injections, risky edit/delete requests).
- **Target metrics:** Zero-Drop Recall >= 95%, Extraction Accuracy, HITL trigger accuracy, p95 local pipeline latency, projected monthly USD cost (<= \$5/month target).

### C. Frontend Static, Unit & Build Checks (`apps/web`)
- **Commands:**
  - `npm --prefix apps/web run lint`
  - `npm --prefix apps/web run typecheck`
  - `npm --prefix apps/web run test` (Vitest component/logic tests)
  - `npm --prefix apps/web run build` (verifies Vite + Tailwind + `vite-plugin-pwa` manifest/SW bundle)

### D. Resource Envelope Check (NFR)
- **Command:** `docker stats --no-stream`
- **Target:** Sum of `postgres` + `api` + `web` container RSS <= 1.2 GB under local test workload.

## 2. Mandatory Live Browser User Journeys (DEV2 Self-Test + Independent QA)
No API-only, mock-only, or screenshot-only substitute permitted. Start real local services (`docker compose up -d`), verify `/api/v1/health` HTTP 200, then open the actual Web entry URL as a real user via browser automation:
1. **Auth & Error State:** Attempt access with wrong Bearer token -> verify clear accessible error alert (`role="alert"`), then enter valid token -> Dashboard loads with zero 5xx/console errors.
2. **Visual & Brand Check (1440px Desktop & 375px iPhone):** Verify Illuminated Ledger light vintage palette, Corbenic Castle corner SVG crest, zero emoji icons, zero horizontal overflow on 375px, and honest Zone 1 Watchdog Phase-2 standby banner.
3. **Manual CRUD & Tier-1 Deterministic Pinning:** Create a task via UI -> verify it appears in correct life area with updated counter -> pin/star it -> verify Tier-1 updates -> edit title/due date -> reload page -> verify persistence from Postgres -> delete task via confirmation modal -> verify removal after reload.
4. **Quick Capture + Raw Provenance Inspection:** Submit multi-item Vietnamese capture through quick capture -> verify `Mới từ Hộp thư` badge -> open raw source modal/panel -> verify immutable `inbox_raw` text matches input verbatim.
5. **HITL Approval Flow:** Trigger a risky mutation (reschedule/delete via capture/chat API) -> verify card appears in HITL Pending Approvals -> click Approve (or Reject) -> verify task updates (or remains unchanged) and persists after reload.
6. **Telemetry Tab:** Switch to Telemetry tab -> verify real traces, prompt version, latency, and estimated monthly cost render from Postgres.

## 3. Mandatory Whole-Branch Review Gate (G5)
Before `DELIVERED`, independent QA/Reviewer reviews the cumulative diff from recorded `BASE_SHA` to integrated Phase 1 HEAD (plus relevant untracked files), re-runs full backend suite + evals + frontend lint/typecheck/build + container RSS check + live browser E2E journeys, and issues verdict (`PASS` / `NEEDS_FIX` / `BLOCKED`) in `ops/reports/PHASE-1-CORE-branch-review.md`.
