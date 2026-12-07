# Task report — T-002 — QA / Reviewer
- Plan revision / contract version: `2` / `1.0`
- Lease generation / reviewer ID: `1` / `bf30525b-f8fe-4b1b-a152-33bddb5ef743`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / commit or diff reference: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` | base `9d9cb6d` + 17 uncommitted new files strictly inside `apps/api/**` (`apps/web/**` untouched/excluded while DEV2 executes `T-005`; zero source edits by QA)
- Environment & URLs: Local Docker Compose (`corbenix-postgres` pg16+pgvector, `corbenix-api` Python `3.12.16`)
- Result: **PASS**

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T002-01 (`REQ-007`, `REQ-008`) | `PlanningService.get_two_tier_workspace(now_utc=...)` returns top-3 Tier 1 in strict deterministic SQL order (`tier1_pinned_at DESC NULLS LAST` -> `overdue` -> `is_important & due<=48h` -> `due_at ASC NULLS LAST` -> `is_important DESC` -> `created_at ASC` -> `id ASC`), accurate `tier1_overflow_count`, 100% of remaining open tasks in 4 fixed `LIFE_AREAS`, done/archived excluded, naive clock rejected | Audited `sql_engine.py`, `repository.py`, `service.py` and independently ran 13 planning tests (including 5-seed x 40-task oracle property test, tie-breakers, 48h boundary, `set_pinned`, and VN `completed_today`); all passed | PASS | `apps/api/app/modules/planning/{sql_engine,repository,service}.py`, `pytest tests/unit -v` (`61 passed`) |
| AC-T002-02 (`REQ-008`) | SQL overload (`>= 3` open deadlines per VN calendar day, splitting `23:30+07` vs `00:30+07`) and stale (`> 5` days untouched open tasks) | Audited `OVERLOAD_DAYS` (`AT TIME ZONE :tz ::date`, `HAVING count(*) >= :threshold`) & `STALE_TASKS` (`last_touched_at < :now - make_interval(days => :days)`); verified VN midnight split, past/future flags, and strict 5d vs 5d+1s boundary tests | PASS | `apps/api/app/modules/planning/sql_engine.py`, `test_overload_respects_vn_midnight_split`, `test_stale_flags_only_open_tasks_untouched_more_than_5_days` |
| AC-T002-03 (`REQ-009`) | Hybrid Search (`corbenix_unaccent` FTS + 768-d `pgvector` HNSW cosine + RRF `k=60` + relevance floor) handles Vietnamese diacritics, excludes unrelated noise, isolates `user_id`, rejects non-768-d vectors | Audited `hybrid_search.py`, `memory/{repository,service}.py`; verified accented-only stopword filter preserves `"cơ"`, punctuation-stripping `build_tsquery` + `corbenix_unaccent` roundtrip on edge strings (`"đặng tiến dũng"`, `"C++ & React-19 / test_var"`, `"🚀🔥"`, `"12345"`, `""`), `assert_embedding_dims` enforced in router/repo/service | PASS | `apps/api/app/modules/memory/{hybrid_search,repository,service}.py`, `pytest` memory tests + live SQL edge check |
| AC-T002-04 (`REQ-012`, `REQ-013`, `REQ-018`) | Pluggable `LLMRouter` (`StubProvider` rule-based, Gemini/Groq/OpenRouter), versioned YAML prompts (`apps/api/app/prompts/*.yaml`) with zero hardcoded prompts in Python, fence-safe rendering, and `TelemetryService` recording `trace_id`, `span_id`, prompt version/hash, latency, tokens, cost from `pricing.yaml` | Audited `llm_router.py`, `telemetry.py`, `pricing.yaml`, `prompts/{loader.py,first_step.yaml}`, `modules/telemetry/{repository,service}.py`; verified `_fence_safe` replaces `<`/`>` and single-pass `re.sub` blocks recursive template injection, `TelemetryService` flushes atomically and `monthly_cost` respects VN calendar month boundaries | PASS | `apps/api/app/core/{llm_router,telemetry,pricing.yaml}`, `apps/api/app/prompts/*`, `apps/api/app/modules/telemetry/*`, `pytest` router/prompt/telemetry tests |
| AC-T002-05 (`REQ-001`, `INV-5`) & `REQ-014` | Zero cross-module imports of `models.py`/`repository.py`; `core` never imports `app.modules`; `core/security.py` uses `hmac.compare_digest` + per-request `Depends(get_settings)` and rejects empty tokens | Verified AST boundary checker (`4 passed`) and `core/security.py` (`verify_token` + `require_bearer_auth` `401` matrix, unicode, `hmac.compare_digest` spy) | PASS | `apps/api/tests/unit/test_module_boundaries.py`, `apps/api/app/core/security.py`, `test_bearer_auth_dependency` |

## Changes / files audited
Strictly scoped to `apps/api/**` (`git status -uall --short apps/api` + `git diff --stat -- . ":(exclude)apps/web"`):
- **New files (17, all inside `T-002` allowed scope):**
  - `apps/api/app/core/{security.py, llm_router.py, telemetry.py, pricing.yaml}`
  - `apps/api/app/prompts/{__init__.py, loader.py, first_step.yaml}`
  - `apps/api/app/modules/planning/{repository.py, sql_engine.py, service.py}`
  - `apps/api/app/modules/memory/{repository.py, hybrid_search.py, service.py}`
  - `apps/api/app/modules/telemetry/{repository.py, service.py}`
  - `apps/api/tests/unit/{test_module_boundaries.py, test_planning_memory_telemetry.py}`
- **Unrelated / protected files verified untouched by DEV1:** `main.py`, `core_routers.py`, `agent_routers.py`, `models.py`, `alembic/**`, `config.py`, `db.py` (`apps/web/**` left completely untouched by QA while DEV2 implements `T-005`).

## Commands and observed results (independently executed by QA)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `git status -uall --short apps/api` & `git diff --stat -- . ":(exclude)apps/web"` | Host Windows | 0 (diff exited 0; PS CRLF stderr notice only) | PASS | Confirmed 17 untracked `T-002` files strictly within allowed scope |
| `docker compose exec -T api pytest tests/unit -v` | Docker `corbenix-api` (`python:3.12.16`) + live Postgres | 0 | PASS | **`61 passed, 1 warning in 3.33s`** (8 `T-001` + 4 `test_module_boundaries` + 49 `test_planning_memory_telemetry`) |
| Independent Python edge-case & DB cleanliness script via `docker compose exec -T api python -` | Docker `corbenix-api` + live Postgres | 0 | PASS | `build_tsquery` + `to_tsquery('simple', corbenix_unaccent(:q))` succeeded cleanly on `'đặng tiến dũng'`, `'C++ & React-19 / test_var'`, `'🚀🔥'` (empty skip), `'12345'`, `''`; all 6 business tables remained at `0` committed rows after test rollbacks; `StubProvider.embed([])` returned `0` vectors |

## Findings (BUG-ID, severity, repro, expected/actual)
No critical, high, or medium defects found. Two low/non-blocking advisories for downstream tasks:
1. **ADV-T002-01 (`low` — carry into `T-003`):**
   - **Location:** `apps/api/app/modules/planning/service.py` lines 142–155 (`stale_tasks`) vs `sql_engine.py` line 58 (`STALE_TASKS`).
   - **Observation:** `stale_tasks()` populates `TaskSummary` using placeholder `None`/`False` values for unselected columns (`description`, `tier1_pinned_at`, `inbox_unreviewed`, `first_step`, `raw_inbox_id`, `is_overdue`, `is_urgent`). If `T-003`'s `/api/v1/dashboard` alert payload needs `is_overdue` or `inbox_unreviewed` on stale alert cards, select those columns or use a dedicated slim summary DTO.
2. **ADV-T002-02 (`low` — carry into `T-006`):**
   - **Location:** `apps/api/app/core/llm_router.py` line 254 (`GeminiProvider.similarity_floor = 0.5`).
   - **Observation:** Live HTTP calls to Gemini/Groq/OpenRouter and real calibration of `GeminiProvider.similarity_floor` remain unverified offline (`NOT_RUN`, approved under Design Decision #5); verify in `T-006 --live` eval pass.

## Limitations / risk / unresolved items
- **Python static lint/typecheck (`ruff` / `mypy`):** `NOT_RUN` (tools not installed in `corbenix-api` container; QA performed no installs).
- **Live external LLM/embedding HTTP calls:** `NOT_RUN` (no live API keys configured in test environment; HTTP adapters verified via `httpx.MockTransport` only).
- **Browser verification:** `N/A` (backend domain core only; no UI or REST endpoints exposed until `T-003` / `T-004` / `T-005`).

## Remaining work / next owner
- Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`): Mark `T-002` `DONE` (unblocking Wave 2 `T-003` & `T-004` once `T-005` also completes/coordinates as planned).
