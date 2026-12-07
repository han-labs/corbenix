# Handover Record — CORBENIX Phase 1 (`PHASE-1-CORE`)

- **Status:** `DELIVERED` (Sprint Exit Gate `PASS` on 2026-12-05T20:59+07:00; Post-Release 2-week live soak & remote merge/push remain separate PO-authorized steps)
- **Author / Brand Owner:** Huynh Gia Han (`https://github.com/han-labs/corbenix`)
- **Branch / Immutable Baseline / Reviewed Head:**
  - Base (`main`, pushed to `origin/main`): `fd8b50591483f236347dab2608cc18329ad459b4`
  - Integrated Feature Branch (`feat/phase1-corbenix-core`, reviewed by `G5-WBR`): `ebe00dc6839575fd807d7e2362434734567ad89d`
  - Whole-Branch Review Report: `ops/reports/PHASE-1-CORE-branch-review.md` — **Verdict: `PASS`** (0 Critical/High defects)
- **Note on Git/Deployment:** Code lives on local branch `feat/phase1-corbenix-core` (NOT merged to `main` and NOT pushed to remote pending explicit PO authorization).

---

## 1. Requirements & Acceptance Criteria Traceability (`REQ-001`..`REQ-019`)

| REQ | Scope Summary | Tasks | Status | Verified Evidence |
|---|---|---|---|---|
| `REQ-001` | Modular Monolith (`apps/api`, `apps/web`, `apps/watcher`), Docker Compose, `.env.example` | `T-001`, `T-007` | PASS | `docker compose ps` all 3 healthy; `README.md` + `.env.example`; `ops/reports/PHASE-1-CORE-branch-review.md` |
| `REQ-002` | Single Postgres 16 + `pgvector`, `user_id` UUID, Alembic + `include_object` + `corbenix_unaccent` trigger | `T-001` | PASS | `alembic check` (`No new upgrade operations detected.`); `test_health_and_schema.py` (8 passed) |
| `REQ-003` | Transactional Zero-Drop `inbox_raw` commit before LLM | `T-004`, `T-006` | PASS | `test_inbox_hitl_telegram.py` (6 passed); 36-sample eval 100.00% Zero-Drop Recall |
| `REQ-004` | Lossless Guardrail (Pydantic v2 + anchors + max 1 repair + fail-open `inbox_unreviewed=true`) | `T-004`, `T-006` | PASS | `test_inbox_hitl_telegram.py` + `tests/evals/` (100% Recall & Extraction after 3 VN bugfixes) |
| `REQ-005` | Multimodal pipeline (text, voice transcript forever + 7d audio purge, local images) | `T-004` | PASS (offline/mocked live APIs `NOT_RUN`) | `test_multimodal_media_auth_traversal_and_7day_audio_purge` + live multipart PNG upload |
| `REQ-006` | Telegram Bot Long Polling + `TELEGRAM_ALLOWED_USER_ID` + concise single reply | `T-004` | PASS (unit/mock; live Telegram `NOT_RUN`) | `test_telegram_allowlist_dedupe_keyboard_and_prompt_injection_defense`; skips cleanly when token empty |
| `REQ-007` | Deterministic SQL Tier-1 ranking (max 3 + manual pin + `+N more` overflow) | `T-002`, `T-003` | PASS | `test_planning_memory_telemetry.py` (49 passed incl. 5-seed property oracle); `T-002-review.md` |
| `REQ-008` | Deterministic Tier-2 100% across 4 fixed life areas + overload (>=3/day VN) & stale (>5d) alerts | `T-002`, `T-003` | PASS | VN midnight boundary test (`23:30+07` vs `00:30+07`), strict `>5d` boundary, live browser check |
| `REQ-009` | Vietnamese Hybrid Search (`corbenix_unaccent` FTS + 768-d `pgvector` HNSW + RRF `k=60` + floor) | `T-002` | PASS | Live Postgres FTS/vector tests + QA edge queries (`T-002-review.md`) |
| `REQ-010` | Daily Rhythm APScheduler (`08:00` / `21:30` `Asia/Ho_Chi_Minh`) + plain-VN preview endpoint | `T-003`, `T-007` | PASS | `test_rhythm_preview_and_apscheduler_lifespan` + live `Tóm tắt ngày` modal |
| `REQ-011` | LangGraph `AsyncPostgresSaver` + `interrupt()` HITL, atomic `pending->resolving->approved|rejected`, restart survival, Web CRUD immediate | `T-004`, `T-007` | PASS | `.\scripts\verify_restart_hitl.ps1` (real `docker compose restart api` + `409` duplicate check) + live browser Journey #5 |
| `REQ-012` | Versioned YAML Prompt Registry (`version` + SHA-256 hash), zero hardcoded Python prompts | `T-002`, `T-004` | PASS | AST hardcoded-prompt test + `apps/api/app/prompts/*.yaml` |
| `REQ-013` | OTel-compatible `agent_traces` & `llm_usage_logs` + `pricing.yaml` + `Thống kê` tab | `T-002`, `T-003`, `T-005B` | PASS | Integration tests + live `Thống kê` view (`G5-WBR`) |
| `REQ-014` | Bearer Token (`hmac.compare_digest`), CORS allowlist, media auth/traversal, prompt-injection defense | `T-002`, `T-003`, `T-004`, `T-006` | PASS | `401`/`400`/`403` tests + 100.00% Injection Defense across eval suite |
| `REQ-015` | Calm Desktop-First Medieval–Vintage Sidebar Dashboard (`Hôm nay`, `Tất cả việc`, `Chờ duyệt`, `Trạm tác tử`, `Thống kê`), official Corbenic logo, plain Vietnamese | `T-005`, `T-005B`, `T-007` | PASS | `typecheck`/`lint`/`vitest (3/3)`/`build` exit 0 + independent QA 6/6 live browser E2E (`1440x900` & `375x812`, `0` errors) |
| `REQ-016` | >= 30-sample Vietnamese Golden Dataset & Automated Eval Runner (offline + `--live`) | `T-006` | PASS (live `--live` `NOT_RUN` pending keys) | 36 samples, **100.00%** Zero-Drop Recall / Extraction / HITL / Injection Defense |
| `REQ-017` | Local container RSS (`postgres` + `api` + `web`) <= 1.2 GB | `T-001`, `T-007`, `G5-WBR` | PASS | Independent `docker stats --no-stream`: **`173.08 MiB`** (~0.169 GB) |
| `REQ-018` | Pluggable Provider Router (`stub`, `gemini`, `groq`, `openrouter`) via `.env` | `T-002`, `T-004` | PASS (mocked HTTP; live keys `NOT_RUN`) | `llm_router.py` unit tests + offline `StubProvider` |
| `REQ-019` | Authorship, Copyright & Brand Protection (`Huynh Gia Han`): Apache 2.0 `LICENSE`, `NOTICE`, `README.md`, manifests, UI footer | `T-001`, `T-005B`, `T-007` | PASS | Verified in `LICENSE`, `NOTICE`, `README.md`, `pyproject.toml`, `package.json`, live UI footer |

---

## 2. Final Integrated Verification Evidence (`G5-WBR`, `ebe00dc`)
- `docker compose exec -T api alembic check` -> exit `0` (`No new upgrade operations detected.`)
- `docker compose exec -T api pytest tests/unit tests/integration tests/evals -v -s` -> exit `0` (**74 passed, 1 skipped** in `13.71s`; 36-sample VN eval **100.00%** across all 4 quality metrics, `p95 = 282.7 ms`, projected Gemini monthly cost `$0.3822 / $5.00`)
- `npm --prefix apps/web run typecheck && lint && test && build` -> all exit `0` (`3/3` Vitest passed)
- `.\scripts\verify_restart_hitl.ps1` -> exit `0` (real container restart HITL + `409` idempotent duplicate check)
- `docker stats --no-stream` -> **`173.08 MiB`** total RSS (`postgres` 53.69 + `api` 101.2 + `web` 18.19 MiB)
- Live Browser E2E (`http://localhost:5173`, `1440x900` & `375x812`, `722d010f-ca06-4c04-aafc-5ddcb05a3370`) -> **6/6 journeys PASS**, `0` console errors, `0` unexpected 4xx/5xx, `0` overflow.

---

## 3. Known Limitations, Non-Blocking Findings & Next Steps
1. **`NOT_RUN` (awaiting real PO API keys in `.env`):** Live Gemini Flash, Groq Whisper, OpenRouter, and Telegram Bot API polling (`pytest tests/evals --live` skipped honestly when `GEMINI_API_KEY` is unset).
2. **`NOT_RUN` (tooling):** Python `ruff`/`mypy` not installed inside `corbenix-api` image.
3. **Non-blocking `G5-WBR` follow-ups (recommended before public open-source release / Phase 2):**
   - `WBR-01` (`medium` defense-in-depth): Validate `source_url` to `https?://` scheme server-side & filter protocol in `<a>` rendering on frontend.
   - `WBR-02` (`low`): Replace static placeholder in `TodayView` when `first_step` is null with a clean optional action/label.
4. **Post-Release Soak (SRS Phase 1 DoD #5):** 2-week real daily usage observation (<= 5 min/day maintenance) with PO's real Telegram/Gemini/Groq keys in `.env`.
5. **Next Releases:** Phase 2 (Windows Watcher + Bidirectional MCP) & Phase 3 (Clean Tech Digest + GitHub Actions CI + ADRs) once PO accepts Phase 1.
