# Task report — T-006 — DEV1
- Plan revision / contract version: `3` / `1.0` (`lease_generation: 1`, worker `bce67950-0c3e-4f68-9e08-826004f1ea6d`)
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / commit or diff reference: `feat/phase1-corbenix-core` (base `7c8dae2`, uncommitted `T-006` changes + Coordinator-approved narrow fix in `apps/api/app/modules/inbox/guardrail.py` `+8/-6`)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T006-01 (`REQ-016`) | `golden_dataset_vi.json` has >=30 realistic VN samples covering 4 life areas, relative VN dates (`chiều mai`, `thứ 6 tuần sau`, `cuối tuần`), URLs, IT terms (`FastAPI, pgvector, PR, deploy`), indirect prompt injection, and HITL mutations | **36 samples** covering all 4 areas, relative + explicit + ambiguous VN dates, multi-URL, IT mixed text, voice/forward channels, 5 prompt-injection/forward cases, and 7 HITL/target cases | PASS | `test_golden_dataset_schema_and_coverage` (`apps/api/tests/evals/golden_dataset_vi.json`) |
| AC-T006-02 (`REQ-016`) | Offline `StubProvider` (rule-based, zero dataset-ID lookup) runs through real Postgres + `InboxGraph` + Lossless Guardrail with Zero-Drop Recall >=95%, HITL accuracy, zero unauthorized injection mutations, and prints structured report | Executed all 36 samples against live Postgres: Zero-Drop Recall **100.00%**, Extraction Accuracy **100.00%**, HITL Accuracy **100.00%**, Injection Defense **100.00%**, p50 **112.3 ms** / p95 **248.6 ms**, Actual cost **$0.000000**, Projected Gemini monthly cost **$0.3822 / $5.00** | PASS | `docker compose exec -T api pytest tests/evals -v -s` |
| AC-T006-03 (`REQ-016`) | `--live` CLI flag cleanly skips/reports without fabricating results when keys are absent, and wires live Gemini/Groq providers when keys are present | `test_live_flag_resolution_behavior` + `pytest tests/evals --live -v -s` printed `LIVE_SKIPPED: Missing GEMINI_API_KEY ... NOT_RUN (no fabricated results)` | PASS | `tests/evals/conftest.py`, `test_live_flag_resolution_behavior`, `pytest tests/evals --live -v -s` |

## Before / After Fix Metrics (`guardrail.py` narrow fix approved by Coordinator)
| Metric | Initial run (before `guardrail.py` fix) | After narrow fix (`+8/-6` general VN rules) |
|---|---|---|
| Zero-Drop Recall | `98.33%` | **`100.00%`** |
| Extraction Accuracy | `80.56%` (FAILED >=90%) | **`100.00%`** |
| HITL Trigger Accuracy | `97.22%` | **`100.00%`** |
| Injection Defense Rate | `100.00%` | **`100.00%`** |
| Latency p50 / p95 (local) | `108.9 ms / 178.1 ms` | `112.3 ms / 248.6 ms` |
| Projected Monthly USD Cost | `$0.3778` | `$0.3822` (vs `<= $5.00` target) |

## Findings uncovered in `guardrail.py` (fixed under Coordinator-approved narrow scope)
1. **`"hoan "` colliding with `"Hoàn thành"`:** Unaccented `"hoan "` in `_RESCHEDULE_VERBS` matched `"Hoàn thành ..."` as `"hoãn"` (`reschedule_task`), causing `vi-005` (`"Hoàn thành slide báo cáo..."`) to be misclassified as a mutation -> replaced `"hoan "` with explicit phrases (`"hoan lich"`, `"hoan viec"`, `"hoan deadline"`, `"hoan hop"`) plus accented `\bhoãn\b`.
2. **Missing `"<time_of_day> nay"` phrases:** `_DUE_PHRASE_EXTRACT_RE` only matched `hom nay` and missed `"tối nay"`, `"sáng nay"`, `"chiều nay"`, `"trưa nay"`, plus leading clock time (`9h30 sáng mai`).
3. **Missing common VN study phrases:** Added `"on bai"`, `"on lai"`, `"doc tai lieu"`, `"doc huong dan"` to `_STUDY_KEYWORDS`.

## Changes / files
- `apps/api/tests/evals/{__init__.py, golden_dataset_vi.json, conftest.py, runner.py, test_evals.py}`
- `apps/api/app/modules/inbox/guardrail.py` (`+8/-6`, narrow scope approved by Coordinator)

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose exec -T api pytest tests/evals -v -s -p no:cacheprovider` | `corbenix-api` + `corbenix-postgres` | `0` | PASS (`3 passed, 1 skipped` live) | 36/36 offline evals passed; 100% recall/accuracy/HITL/injection defense |
| `docker compose exec -T api pytest tests/evals --live -v -s -p no:cacheprovider` | `corbenix-api` + `corbenix-postgres` | `0` | PASS (`3 passed, 1 skipped` cleanly) | Printed `LIVE_SKIPPED` notice; zero fabricated live numbers |
| `docker compose exec -T api pytest tests/unit tests/integration -q -p no:cacheprovider` | `corbenix-api` + `corbenix-postgres` | `0` | PASS (`71 passed`) | Full regression green after `guardrail.py` fix |
| Postgres DB row count check (`inbox_raw`, `tasks`, `pending_approvals`) | `corbenix-postgres` | `0` | PASS (`0`, `0`, `0`) | All disposable eval rows cleaned cleanly |

## Limitations / risk / unresolved items
- **Live external `--live` eval execution:** `NOT_RUN` (skipped cleanly because `GEMINI_API_KEY` is unset in `.env`); offline `StubProvider` cost projection (`$0.3822/month`) is an estimate from recorded token counts + `pricing.yaml` Gemini Flash rates scaled to 600 captures/month.
- **Browser verification:** `N/A` (backend evaluation suite only; UI journeys covered by `T-007`).

## Remaining work / next owner
- Coordinator audit of `T-006` diff & evidence, commit, and transition to mandatory integrated `G5-WBR` once `T-007` completes. DEV1 does NOT mark `T-006` DONE.
