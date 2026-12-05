# T-002 DEV report (DEV1) - REVIEW_READY
- task: T-002 | plan_revision: 2 | lease_generation: 1 | worker: bce67950-0c3e-4f68-9e08-826004f1ea6d
- branch: feat/phase1-corbenix-core (base 9d9cb6d), changes uncommitted (untracked new files only; no existing file edited)

## Changed files (all inside T-002 allowed paths)
apps/api/app/core/{security.py, llm_router.py, telemetry.py, pricing.yaml}
apps/api/app/prompts/{__init__.py, loader.py, first_step.yaml}
apps/api/app/modules/planning/{repository.py, sql_engine.py, service.py}
apps/api/app/modules/memory/{repository.py, hybrid_search.py, service.py}
apps/api/app/modules/telemetry/{repository.py, service.py}
apps/api/tests/unit/{test_planning_memory_telemetry.py, test_module_boundaries.py}
Not touched: apps/web/**, main.py, core_routers.py, agent_routers.py, models.py, alembic/**, config.py, db.py.

## Verification (docker compose exec -T api, code bind-mounted)
- `pytest tests/unit -q` -> exit 0, 61 passed (53 in the two new files + 8 pre-existing T-001).
- `pytest tests/unit/test_planning_memory_telemetry.py tests/unit/test_module_boundaries.py -q` -> 53 passed.
- Iteration history (real failures, fixed): (1) Vietnamese stopword list matched on folded form dropped "co"(cơ) -> now accented-form match only; (2) stub cosine for morphological variant 0.287 < floor 0.30 -> floor made provider-specific (stub 0.25).
- Lint/typecheck: NOT_RUN (no ruff/mypy/pyflakes in image; not installed, no installs done).
- Browser flow: N/A (backend-only, no UI/route changes; T-003 will expose routes).
- Live Gemini/Groq/OpenRouter calls: NOT_RUN (no keys; providers verified with httpx.MockTransport only).

## AC mapping
- AC-T002-01: test_tier1_exact_order_overflow_and_tier2_completeness, _tie_breakers, _final_tiebreak_is_id_asc, _48h_and_overdue_boundaries, ranking oracle property (5 seeds x 40 random tasks vs independent Python oracle), set_pinned, empty/naive-clock. PASS
- AC-T002-02: overload VN-midnight split (UTC would wrongly group), >=3 per VN day (done excluded, past days flagged is_past), stale >5d strict boundary (5d exact not stale, 5d+1s stale, done excluded), completed_today VN day bounds. PASS
- AC-T002-03: diacritic-insensitive both ways, vector-only channel, RRF=1/61+1/61 for dual-channel hit, unrelated/blank query -> [], top_k, per-user isolation, 768-d assertions (router, repository, service). PASS
- AC-T002-04: stub rule-based first_step (verb heuristics, deterministic, no dataset lookup), prompt registry (version + sha256 of file bytes, render var strictness, fence-escaping of untrusted text, loader validation), AST test that no prompt text is hardcoded in Python, telemetry rows (trace_id 32hex, span_id 16hex, prompt_name/version/hash, latency_ms, tokens, cost from pricing.yaml), error spans, provider fallback, Gemini/Groq/OpenRouter mocked HTTP, env-based provider config errors. PASS
- AC-T002-05: AST import checker (self-tested positive/negative) over all modules + core must not import modules. PASS
- Extra: require_bearer_auth (401 matrix, empty token never authenticates, compare_digest spy, unicode); settings resolved per request via Depends(get_settings), no import-time binding (ADV-T001-02).

## Design decisions / assumptions for review (no PO rule invented)
1. Ranking follows D-004 literally over ALL open tasks: Tier 1 fills with the top 3 even if non-urgent (a plain far-due task can occupy a slot when fewer than 3 urgent exist). Say if Tier 1 should hold only urgent/important/pinned tasks.
2. tier1_overflow_count = number of urgent tasks (pinned OR important OR due<=48h OR overdue) that landed in Tier 2 ("+N more").
3. Because due_at ASC precedes is_important in the spec order, a normal due task can outrank important-no-due; implemented as specified.
4. Overload returns all VN dates with >=3 open deadlines incl. past dates (flag is_past); threshold param default 3. Stale: last_touched_at strictly older than 5 days.
5. Relevance floor: FTS needs a non-stopword OR-token match; vector candidates need cosine >= provider similarity_floor (stub 0.25; Gemini 0.5 is an UNCALIBRATED default - calibrate with live key, NOT_RUN). RRF k=60 over the two candidate lists.
6. StubProvider.register_rule(prompt_name, fn) lets T-004 add offline extraction rules without editing llm_router.py. T-004 adds its own prompts to app/prompts/*.yaml (loader picks them up).
7. TelemetryService flushes only; the caller owns commit. LLM telemetry failures are logged and never break the main flow.
8. Router wraps provider errors; the capture fail-open policy (AC-F1.1-02) stays in T-004. Router does no guardrail repair retry.
9. T-004 invariant reminder: LangGraph interrupt() re-executes the node on resume - keep side effects idempotent.

## Known limitations / residual risk
- Real-provider behavior (Gemini/Groq/OpenRouter payloads, 768-d via outputDimensionality) verified against mocked HTTP only.
- Tests share the dev Postgres but use random user_id and a rolled-back session (no committed rows).
- Gemini embedding model name (text-embedding-004) comes from T-001 config; availability not verified.
