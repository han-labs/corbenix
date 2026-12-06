# Task report — T-018 — DEV1
- Plan revision / contract version: `Phase 3 rev 1` / `3.0`
- Lease generation / worker ID: `1` / `bce67950-0c3e-4f68-9e08-826004f1ea6d` (DEV1, Gemini 4 Hydrogen XHigh)
- Branch / base commit: `feat/phase3-digest-rag-selfhost` (`b17fd89` + scoped `T-018` working-tree changes)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Alembic `0005_digest_sources_and_grounding` | Create `digest_sources` table and add `digest_items.{embedding vector(768) HNSW, citation_grounded}`; `alembic upgrade head && alembic check` exits `0`. | Created [0005_digest_sources_and_grounding.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/alembic/versions/0005_digest_sources_and_grounding.py) (revision `0005_digest_sources_grounding`, 28 chars `<=32`) synced with [digest/models.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/digest/models.py). `alembic upgrade head`, `alembic check`, and `alembic current` all exited `0`. | PASS | [0005_digest_sources_and_grounding.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/alembic/versions/0005_digest_sources_and_grounding.py) |
| AC-2 — AI RSS/Blog Whitelist (`GET/POST/PATCH/DELETE /api/v1/digest/sources`) | Auto-seed 6 authoritative AI feeds when user has 0 sources; CRUD enforces `http(s)` URL validation (`WBR-01`) & `404` on unknown IDs. | Implemented `DEFAULT_AI_SOURCES` + `DigestSource` CRUD in [service.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/digest/service.py) and [router.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/digest/router.py). Verified via unit tests & live HTTP `200`/`201`/`404` checks on `:8000`. | PASS | [test_digest_curator.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_digest_curator.py#L105-L154) |
| AC-3 — Async Fetcher, URL + Vector Dedup, Maker–Critic LangGraph & `POST /api/v1/digest/refresh` | `httpx` + stdlib XML/HTML RSS/Atom fetcher; dedup by normalized URL + `>=0.90` cosine vector similarity; `filter_drama -> maker -> critic` LangGraph (max 1 revision, drops ungrounded drafts cleanly) using YAML prompts `digest_maker.yaml` & `digest_critic.yaml`; scheduled daily job `daily_ai_digest_refresh`. | Implemented [fetcher.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/digest/fetcher.py), [curator_graph.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/digest/curator_graph.py), [digest_maker.yaml](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/prompts/digest_maker.yaml), [digest_critic.yaml](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/prompts/digest_critic.yaml), and scheduled hook in [agent_routers.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/agent_routers.py#L121-L246). | PASS | [test_digest_curator.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_digest_curator.py#L157-L320) |
| AC-4 — Evals & `INV-5` Boundary + Suite Verification | `test_digest_eval.py` achieves `>= 95%` drama filter accuracy & `>= 98%` Citation Grounding Rate; `test_module_boundaries.py` passes (`0` failures). | `test_digest_eval.py`: **100.0% (20/20)** Drama Filter Accuracy and **100.0% (18/18, 0 leaked)** Citation Grounding Rate. `15/15` targeted tests (`INV-5` + Digest unit/integration/evals) PASSED. Full branch run had `124 passed, 1 skipped, 1 failed` due solely to out-of-scope `memory/service.py:456` (`T-019`). | PASS (scoped `T-018`) | [test_digest_eval.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/evals/test_digest_eval.py) |
| AC-5 — Scope hygiene | Zero edits outside `T-018` `allowed_scope` (`pyproject.toml`, `main.py`, `core/**`, `memory/**`, `apps/web/**` untouched). | Confirmed via `git status --short`: DEV1 edited only `0005_digest_sources_and_grounding.py`, `app/modules/digest/**`, `app/prompts/digest_{maker,critic}.yaml`, `app/agent_routers.py`, `test_digest_curator.py`, `test_digest_eval.py`, `T-018-dev.md`. | PASS | `git status --short` |

## Changes / files
- Migration:
  - `apps/api/alembic/versions/0005_digest_sources_and_grounding.py`
- Prompt templates:
  - `apps/api/app/prompts/digest_maker.yaml`
  - `apps/api/app/prompts/digest_critic.yaml`
- Digest module:
  - `apps/api/app/modules/digest/models.py`
  - `apps/api/app/modules/digest/schemas.py`
  - `apps/api/app/modules/digest/repository.py`
  - `apps/api/app/modules/digest/fetcher.py`
  - `apps/api/app/modules/digest/curator_graph.py`
  - `apps/api/app/modules/digest/service.py`
  - `apps/api/app/modules/digest/router.py`
- Scheduler hook:
  - `apps/api/app/agent_routers.py` (`_run_daily_ai_digest_refresh`, `daily_ai_digest_refresh`)
- Unit & Eval tests:
  - `apps/api/tests/unit/test_digest_curator.py`
  - `apps/api/tests/evals/test_digest_eval.py`

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose exec -T api alembic upgrade head` & `alembic check` & `alembic current` | Docker `corbenix-api` | 0 | PASS | Upgraded `0004_agent_integ_digest_3d -> 0005_digest_sources_grounding (head)`; `No new upgrade operations detected.` |
| `docker compose up -d --build api` | Host -> Docker | 0 | PASS | Rebuilt & restarted `corbenix-api` (installing `pypdf-5.9.0` from `pyproject.toml`) |
| `docker compose exec -T api pytest tests/unit/test_module_boundaries.py tests/unit/test_digest.py tests/unit/test_digest_curator.py tests/integration/test_digest_and_wave5.py tests/evals/test_digest_eval.py -v -s -p no:cacheprovider` | Docker `corbenix-api` | 0 | PASS | `15 passed in 3.62s`; `[DIGEST EVAL] Drama/Clickbait Filter Accuracy: 100.0% (20/20)`; `[DIGEST EVAL] Cases=18 \| PublishedGrounded=8/8 \| RejectedHallucinations=10/10 \| Leaked=0 \| CitationGroundingRate=100.0% \| PublishedPrecision=100.0%` |
| `docker compose restart api` & `alembic check` | Host -> Docker | 0 | PASS | Container restarted; `No new upgrade operations detected.` |
| Live HTTP verification on `http://localhost:8000` (`/api/v1/health`, `/api/v1/digest/sources` CRUD, `GET /api/v1/digest`) | Host -> `localhost:8000` | 0 | PASS | `health: 200 ok`; `sources: 200` (6 seeded AI feeds); `POST 201 -> PATCH 200 (enabled=False) -> DELETE 200 (deleted=True)`; `/digest` returned `citation_grounded: True` |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | Docker `corbenix-api` | 1 | PARTIAL (see Finding) | `124 passed, 1 skipped, 1 failed in 24.99s` — **0 failures in `T-018` files**; single failure is `test_no_prompt_text_hardcoded_in_python_sources` at `memory/service.py:456` (DEV2 `T-019` scope) |

## Findings (BUG-ID, severity, repro, expected/actual)
- Cross-task observation (Medium, out of `T-018` scope): in shared branch `feat/phase3-digest-rag-selfhost`, `test_no_prompt_text_hardcoded_in_python_sources` failed on `apps/api/app/modules/memory/service.py:456` (`system_prompt = "Bạn là trợ lý tra cứu tài liệu..."` added by `T-019`). Left untouched per `forbidden_scope: apps/api/app/modules/memory/**`; flagged for Coordinator / DEV2 to externalize into `app/prompts/*.yaml`.
- Self-caught during initial unit test: `validate_http_url()` raises `ValueError` on unsafe schemes (`javascript:alert(1)`) rather than returning `None`. Wrapped inside `_safe_validate_url` in `digest/fetcher.py` so malicious RSS feed links are cleanly skipped rather than aborting parsing of valid items in the same feed.

## Limitations / risk / unresolved items
- `test_live_golden_dataset_evals` skipped intentionally (`CORBENIX_RUN_LIVE_EVALS` unset).
- Live network crawl of external RSS feeds was verified deterministically via `httpx.MockTransport` RSS 2.0 + Atom XML tests and live `/digest/sources` CRUD on `:8000` rather than hitting live public internet blogs inside tests.
- Full pytest suite currently exits `1` due solely to `T-019`'s `apps/api/app/modules/memory/service.py:456` failing `test_no_prompt_text_hardcoded_in_python_sources` (all `T-018` tests pass `100%`).

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) to audit `T-018`, ask DEV2 (`T-019`) to extract `memory/service.py:456` prompt into YAML so full `pytest` reaches `0` failures, and proceed to Wave P3-2 (`T-020` & `T-021`).
