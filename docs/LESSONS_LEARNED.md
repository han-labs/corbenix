# Agent Playbook & Lessons Learned (Token-Efficient)

> **Purpose:** Repo-local operational guardrails for `Coordinator`, `Dev1`, `Dev2`, `Reviewer`. Scan once at startup; never override current SRS/PO rules; never store secrets or PII.

## Hard Engineering Guardrails (DO / DON'T)

| ID | Scope | Rule (Root Cause -> Mandatory Action) |
|---|---|---|
| `L-001` | Orchestration | **Never spawn subagents for Dev1/Dev2/Reviewer.** Always dispatch strictly to registered standalone chats in `ops/SESSIONS.md` via `send_message` + mailbox; keep file scopes 100% disjoint (`apps/api/**` vs `apps/web/**`). |
| `L-002` | Orchestration | **Cold standalone chats after restart.** If Antigravity restarted, verify liveness (60–90s `TimerCondition: "any"`) or ask PO to tap the cold tab once before assuming delivery. |
| `L-003` | Live Data Safety | **Never touch PO's live DB config/data.** PO has real encrypted API keys (`agent_configs`), `@corbenix_bot` config, live tasks & memories under `corbenix_default_user_id`. Isolate tests with `uuid.uuid4()`, clean up only E2E smoke artifacts, and NEVER run `seed_demo.py --reset` against the live DB. |
| `L-004` | DB / Alembic | **Alembic rev IDs <= 32 chars & full model imports.** `alembic_version.version_num` is `VARCHAR(32)`. Register every new ORM model in BOTH `apps/api/app/main.py` AND `apps/api/alembic/env.py`; run `alembic upgrade head && alembic check` (must exit `0`). |
| `L-005` | Architecture | **Enforce `INV-5` & `INV-6`.** Never import another module's `models.py`/`repository.py` directly (use public `Service` or composition hooks in `agent_routers.py`/`core_routers.py`). Never hardcode system prompts in `.py` files — store all prompts in `apps/api/app/prompts/*.yaml`. |
| `L-006` | Testing & Auth | **Isolate lifespan in `TestClient` & redact secrets.** Read `app.dependency_overrides.get(get_settings)` in lifespan so tests never boot PO's live Telegram bot. Always attach log redaction filters (`/bot<TOKEN>`) to `httpx`/`telegram` loggers. |
| `L-007` | AI / Telemetry | **Attribute telemetry to the actual model/provider called.** E.g. `LLMRouter.embed()` must log `embedding_model`, NOT the primary LLM model. Never break existing key sets in `/api/v1/telemetry/ai-surfaces` (add fields additively). |
| `L-008` | AI Agent Design | **Real Agent, zero fake demos.** Separate deterministic SQL reads/writes (fast, exact, $0) from LLM tool-calling. Bound agent loops (`max_steps`), guard destructive actions via HITL (`pending_approvals`), align static system prompt prefix for KV cache hits, cache query embeddings (`core/cache.py`), and keep soft-deleted (`deleted_at IS NOT NULL`) items out of SQL/RAG/Memory. |
| `L-009` | Frontend / PWA | **Zero `.font-mono`, calm Retro-Parchment Codex UI.** Use `Newsreader` (headings) + `Inter` + `tabular-nums` (all numbers), warm vellum `#EFE6D2` + cream cards + `#334633` forest sidebar. Plain natural Vietnamese UI copy (no DevOps/architecture jargon). Keep Service Worker `skipWaiting`/`clientsClaim` + `no-cache` on `index.html`. |
| `L-010` | Verification | **Real E2E before `REVIEW_READY`.** Backend: `alembic check` + full `pytest`. Frontend: `typecheck` + `lint` + `vitest` + `build` + live headless Chromium click/interaction check against Docker `:8000`/`:5173`. Report exact commands/outputs; mark unavailable checks `NOT_RUN`. |

## Confirmed PO Preferences (Current)
- **Language:** Vietnamese with PO; English for code, filenames, engineering records, and structured GitHub PRs (`feat(...): ...`).
- **Brand & Copy:** Subtle Corbenix castle sanctuary aesthetic (`Corbenix - Personal Work Sanctuary`), **Liod** knight-shield (`🛡️`) AI companion, always use `Agent` (never `"tác tử"`/`"tác nhân"`); **NEVER** paste personal lore stories into README or UI.
- **Navigation (5 tabs):** `Bảng việc` -> `Trợ lý AI` -> `Bảng tin` -> `Trạm Agent` -> `Giám sát`.
- **Telegram UX:** Short, phone-friendly Vietnamese with clear source emojis: `📋` (Bảng việc / HITL / Rhythm), `🛡️` (Liod), `🤖` (Trạm Agent — Codex/Antigravity, with compact `Công cụ: ...` sub-line).
- **Login Footer:** Professional copyright + portfolio link (`© 2026 Huynh Gia Han · Apache-2.0 · https://han-labs.github.io`) ONLY on the Login page (`AuthGate.tsx`).
- **Workflow & QA:** Dev1 & Dev2 run thorough self-tests + Coordinator audits; minimize intermediate Reviewer calls to save tokens unless PO requests formal WBR. Never commit/push/merge into `main` without explicit PO approval.
- **Live Stack & Security:** Keep `agent_configs` failover chain intact (Gemini + OpenRouter + Groq STT + Gemini Embedding + Telegram); zero fake live metrics; zero telemetry/data sent outside PO's configured endpoints.

## Review Rhythm
- **Daily / Wave Check:** Track active phase, commit HEAD, and open tasks in `docs/PROJECT_STATE.md`.
- **Weekly / Milestone Retro:** Deduplicate recurring bugs into the table above; retire obsolete rules to keep this file under 80 lines.
