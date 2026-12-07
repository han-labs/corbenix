# Task report — T-019 — DEV2
- Plan revision / contract version: `1` / `3.0`
- Lease generation / correlation ID: `1` / `assign-t019-gen1`
- Actual model / effort: Gemini 4 Hydrogen (`XHigh`)
- Workspace / branch / commit or diff reference: `c:\Users\huynh\Study\Ideas Project\corbenix` / `feat/phase3-digest-rag-selfhost` (scoped `T-019` working-tree changes)
- Result: `REVIEW_READY`

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-1 — Pure-Python `pypdf` & Rebuilt API Container | Add `"pypdf>=5.1.0,<6.0.0"` to `apps/api/pyproject.toml`, rebuild `corbenix-api` cleanly (`docker compose up -d --no-deps --build api`), and verify healthy on `:8000`. | Added `pypdf>=5.1.0,<6.0.0` (`pypdf-5.9.0` installed in container image); rebuilt `corbenix-api` cleanly and verified `GET /api/v1/health` returns `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}`. | PASS | [pyproject.toml](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/pyproject.toml#L27-L30) |
| AC-2 — Structured JSON Logging & Token Budget Manager | `JsonLogFormatter` emits single-line valid UTF-8 JSON with UTC `...Z` timestamp, `level`, `logger`, `message`, `module`, optional `trace_id`, and zero leaked secrets; `configure_logging()` wired in `main.py`; `trim_context_chunks` enforces token ceiling cleanly. | Implemented `core/logging_config.py` (with Bearer/secret redaction and `CORBENIX_LOG_FORMAT`/`CORBENIX_LOG_LEVEL` env resolution), wired `configure_logging()` in `create_app()`, and implemented `estimate_tokens` (Vietnamese diacritic + CJK/ASCII weights) + `trim_context_chunks` in `core/token_budget.py`. Verified both via unit tests and live container stdout logs. | PASS | [logging_config.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/core/logging_config.py), [token_budget.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/core/token_budget.py), [main.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/main.py#L36-L40), [test_document_rag.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_document_rag.py) |
| AC-3 — PDF/MD/TXT Document Ingestion & Cited Document RAG Endpoints | `doc_parser.py` parses `.pdf`/`.md`/`.txt` (`<= 10 MB`, rejects unsupported/empty `422`, strips `\x00`), chunks (`900`/`150` overlap) with page/section citations; `POST /api/v1/context-items/upload-document` embeds into `ContextItem`; `POST /api/v1/context-items/ask` answers using Hybrid Search + token budget + YAML prompt [document_rag_ask.yaml](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/prompts/document_rag_ask.yaml) (and honest fallback on zero matches). | Implemented `doc_parser.py`, `create_context_items_batch` + allowlisted `task_id`/`life_area` filters in `repository.py`, `ingest_document` & `ask_documents` in `service.py` (using `LLMRouter.complete_structured("document_rag_ask", ...)` per Coordinator scope addendum), and bounded streaming upload + FK validation (`422`) in `router.py`. Verified unit tests and live `POST /api/v1/context-items/ask` on `:8000`. | PASS | [doc_parser.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/memory/doc_parser.py), [schemas.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/memory/schemas.py), [repository.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/memory/repository.py), [service.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/memory/service.py), [router.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/modules/memory/router.py), [document_rag_ask.yaml](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/app/prompts/document_rag_ask.yaml) |
| AC-4 — Retrieval ML Eval (`Recall@5` / `MRR`), Boundaries & Full Pytest | `test_document_rag.py`, `test_retrieval_eval.py` (comparing FTS-only vs Vector-only vs Hybrid RRF `k=60`, asserting `Recall@5 >= 0.90` & `MRR >= 0.80`), `test_module_boundaries.py`, and full `pytest` pass (`0` failures). | Evaluated 14 technical docs / 12 queries in Postgres + pgvector: FTS-only (`Recall@5=0.8333`, `MRR=0.8333`), Vector-only (`Recall@5=0.9167`, `MRR=0.9167`), Hybrid RRF `k=60` (`Recall@5=0.9167`, `MRR=0.9167`); targeted tests `11 passed`, full suite `125 passed, 1 skipped` (zero warnings from `T-019` code), `alembic check` exited `0`. | PASS | [test_document_rag.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_document_rag.py), [test_retrieval_eval.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/evals/test_retrieval_eval.py), [test_module_boundaries.py](file:///c:/Users/huynh/Study/Ideas%20Project/corbenix/apps/api/tests/unit/test_module_boundaries.py) |
| AC-5 — Strict Scope Compliance | Zero edits outside `allowed_scope` (`alembic/`, `modules/digest/`, `agent_routers.py`, `apps/web/`, `docs/`) plus Coordinator-authorized `apps/api/app/prompts/document_rag_ask.yaml`. | Verified via `git status --short`: zero overlap with `T-018` or forbidden directories. | PASS | File list below |

## Changes / files
All edits strictly scoped within `T-019` allowed paths + Coordinator scope addendum (`document_rag_ask.yaml`):
- Modified:
  - `apps/api/pyproject.toml` (`pypdf>=5.1.0,<6.0.0`)
  - `apps/api/app/main.py` (`configure_logging()` in `create_app()`)
  - `apps/api/app/modules/memory/schemas.py`
  - `apps/api/app/modules/memory/repository.py`
  - `apps/api/app/modules/memory/service.py`
  - `apps/api/app/modules/memory/router.py`
- Created:
  - `apps/api/app/core/logging_config.py`
  - `apps/api/app/core/token_budget.py`
  - `apps/api/app/modules/memory/doc_parser.py`
  - `apps/api/app/prompts/document_rag_ask.yaml`
  - `apps/api/tests/unit/test_document_rag.py`
  - `apps/api/tests/evals/test_retrieval_eval.py`
  - `ops/reports/T-019-dev.md`

## Commands and observed results (post-final-edit)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose up -d --no-deps --build api` | Host -> Docker Desktop | 0 | PASS | Built image cleanly (`pypdf-5.9.0`), recreated & started healthy `corbenix-api` on `:8000` |
| `docker compose exec -T api pytest tests/unit/test_document_rag.py tests/evals/test_retrieval_eval.py tests/unit/test_module_boundaries.py -s -v -p no:cacheprovider` | Docker `corbenix-api` + Postgres/pgvector | 0 | PASS | `11 passed in 2.21s`; FTS-only `0.8333 / 0.8333`, Vector-only `0.9167 / 0.9167`, Hybrid RRF `0.9167 / 0.9167` (`Recall@5 / MRR`) |
| `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | Docker `corbenix-api` + Postgres/pgvector | 0 | PASS | `125 passed, 1 skipped in 26.87s` (`test_no_prompt_text_hardcoded_in_python_sources` & INV-5 boundaries passing) |
| `docker compose exec -T api alembic check` | Docker `corbenix-api` | 0 | PASS | `No new upgrade operations detected.` |
| Live HTTP `GET /api/v1/health` + `POST /api/v1/context-items/ask` + `docker compose logs --tail=8 api` | Live `:8000` | 0 | PASS | `HEALTH: ok / pgvector: true`; `LIVE_ASK` returned grounded citation `[1]` (`30/1600 tokens`, `matched_by=["fts","vector"]`, `34 ms`); stdout emitted single-line UTF-8 JSON logs with `trace_id` |

## Limitations / notes
- `tests/evals/test_retrieval_eval.py` benchmarks offline `StubProvider` hashed 768-d embeddings + PostgreSQL `corbenix_unaccent` FTS (`14` docs, `12` queries). Live external LLM prompt completion is also tested cleanly in `test_memory_service_ask_http_provider_and_failover` with mocked HTTP provider + failure fallback.
- `1 skipped` in full `pytest` corresponds to the pre-existing `@pytest.mark.live` guard in `test_evals.py` when `--live` is not passed.

## Remaining work / next owner
- **Next owner:** Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`) to close Wave P3-1 (`T-018` + `T-019`) and dispatch Wave P3-2 (`T-020` Frontend UI + `T-021` Packaging/Benchmarks).
