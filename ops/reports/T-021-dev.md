# Development Report — T-021: Phase 3 Feature 3.2 Open-Source Self-Host Packaging

- **Task:** `T-021` (`revision: 1`, `contract: 3.0`, `lease_generation: 1`)
- **Author:** `dev1` (`bce67950-0c3e-4f68-9e08-826004f1ea6d`, Gemini 4 Hydrogen XHigh)
- **Branch:** `feat/phase3-digest-rag-selfhost` (base `89d1444`, uncommitted working changes cleanly scoped to `T-021`)
- **Status:** `REVIEW_READY`

---

## Summary of Changes (Strictly Within Allowed Scope)

1. **Architecture Decision Records (`docs/adr/`):**
   - `docs/adr/ADR-001-modular-monolith-single-postgres.md`: Modular Monolith (`INV-5`) backed by PostgreSQL 16 + pgvector over microservices.
   - `docs/adr/ADR-002-deterministic-sql-vs-probabilistic-llm.md`: Deterministic SQL/Python guardrails vs bounded LLM extraction & FinOps telemetry.
   - `docs/adr/ADR-003-hybrid-rag-document-chunking-token-budget.md`: `corbenix_unaccent` GIN FTS + 768-d HNSW + RRF `k=60`, `pypdf`/MD/TXT `900`/`150` chunking, and pure-stdlib Unicode/Vietnamese `token_budget`.
   - `docs/adr/ADR-004-durable-langgraph-hitl-and-maker-critic.md`: Durable `AsyncPostgresSaver` HITL pause/resume (`PendingApproval`) and bounded `DigestCuratorGraph` (`max_revisions=1`) citation grounding.
   - `docs/adr/ADR-005-bidirectional-mcp-and-permission-policy.md`: Inbound MCP server (`MCP_PROTOCOL_VERSION = "2025-03-26"`), external `PermissionPolicy` default-deny (`write`/unlisted -> `ask`), secret-hygienic `headers_env`, and non-blocking Watchdog (`4401` WS auth).

2. **Reproducible Benchmark Harness & Report (`scripts/run_benchmarks.py`, `docs/BENCHMARKS.md`):**
   - Added Python 3.10+ stdlib harness auto-dispatching backend pytest evals cleanly via host Python or `docker compose exec -T api`.
   - Supports offline baseline + `--live` mode (`--provider auto|gemini|groq|openrouter|openai_compatible`, `--base-url`, `--model`, `--api-key`), cleanly recording `NOT_RUN` when keys/endpoints are absent.
   - Executed `python scripts/run_benchmarks.py` and generated `docs/BENCHMARKS.md` purely from observed runs on this machine:
     - Inbox Golden Eval (`36` samples): **100.00%** Zero-Drop Recall, **100.00%** Extraction Accuracy, **100.00%** HITL Trigger Accuracy, **100.00%** Injection Defense, p50/p95 `145.3 ms / 318.2 ms`, projected monthly `$0.3822 / $5.00 target`.
     - Digest Eval: **100.0% (20/20)** Drama Filter Accuracy, **100.0%** Citation Grounding Rate (`18` cases: `8/8` grounded, `10/10` hallucinations rejected, `0` leaked).
     - Retrieval Eval (`14` docs, `12` queries): FTS-only `0.8333 / 0.8333`, Vector-only `0.9167 / 0.9167`, Hybrid RRF (`k=60`) **0.9167 Recall@5 / 0.9167 MRR**.
     - Document Chunker & Token Budget: `9701` chars -> `11` chunks (`1.183 ms`), `trim_context_chunks` 50-run p50 `1.992 ms` (`8` chunks, `1788` tokens).
     - Windows Watchdog: `6` unittest tests **PASS** (`0.72s`), process RSS **19.67 MiB** (`< 30 MiB` budget).
     - Docker Compose Runtime RSS: **215.13 MiB (`0.21 GiB`)** total (`corbenix-postgres` `82.07 MiB`, `corbenix-api` `115.5 MiB`, `corbenix-web` `17.56 MiB`, well under `<= 1.2 GiB` gate).
     - `--live` Eval: **NOT_RUN** (`LIVE_SKIPPED: Missing GEMINI_API_KEY (or configured provider API key) in .env`).

3. **GitHub Actions CI (`.github/workflows/ci.yml`):**
   - `backend-unit-and-policy`: Python 3.12 (`pip install -e ./apps/api`), non-DB unit/policy/boundary/digest-eval `pytest` suite + `python -m unittest apps/watcher/tests/test_watcher.py`.
   - `frontend-quality`: Node 22, `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` in `apps/web`.
   - `docker-compose-validate`: `cp .env.example .env && docker compose config -q`.

4. **PostgreSQL Backup & Restore (`scripts/backup_db.ps1`, `scripts/restore_db.ps1`):**
   - `backup_db.ps1`: runs `pg_dump --clean --if-exists --no-owner --no-privileges` inside `postgres` container and copies UTF-8 SQL cleanly via `docker compose cp` (default `data/backups/` gitignored directory or `-OutFile`), reporting byte size and `CREATE TABLE` count.
   - `restore_db.ps1`: requires interactive confirmation (`RESTORE`) or `-Force`, executes `psql -v ON_ERROR_STOP=1`, prints row counts for `alembic_version`, `tasks`, `inbox_raw`, `context_items`, `pending_approvals`, `digest_items`, and probes `/api/v1/health`.

5. **Multi-stage `apps/api/Dockerfile`, `.env.example`, `README.md`:**
   - Refactored `apps/api/Dockerfile` into 2-stage (`builder` `/opt/venv` -> `runtime` slim image with `PYTHONPATH=/app`, `285MB` total) keeping Compose bind mounts cleanly compatible and zero stray `.egg-info` files in `/app`.
   - Updated `.env.example` with `CORBENIX_LOG_FORMAT=json`, `CORBENIX_LOG_LEVEL=INFO`, `CORBENIX_MCP_SERVERS_PATH=/app/mcp_servers.json`, `TELEGRAM_ALLOWED_CHAT_ID`, and Ollama `openai_compatible` / host Watcher comments (zero personal paths or secrets).
   - Updated `README.md` covering Phase 1–3 capabilities, <=10m self-host quickstart, Ollama/`--live` guide, backup/restore, Watchdog/MCP, ADRs, benchmarks, and preserving **Huynh Gia Han** copyright and Apache 2.0 + `NOTICE` attribution.

---

## Verification Evidence & Commands

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Non-DB CI Backend Selector (offline DB URL) | `docker compose exec -T -e DATABASE_URL=postgresql+asyncpg://ci:ci@127.0.0.1:5432/ci ... api pytest ...` | **PASS** (exit `0`) | `48 passed, 38 deselected` (pure non-DB unit/policy/boundary/digest-eval checks) |
| Benchmark Generation (Offline) | `python scripts/run_benchmarks.py` | **PASS** (exit `0`) | Generated `docs/BENCHMARKS.md`; Watchdog RSS `19.67 MiB`; Docker RSS `215.13 MiB` |
| Benchmark `--live` Missing-Key Probe | `python scripts/run_benchmarks.py --live --output data/backups/_t021_live_probe.md` | **PASS** (`NOT_RUN` honest skip, exit `0`) | Output logged `LIVE_SKIPPED: ... NOT_RUN`; temp file deleted cleanly |
| Backup & Restore Roundtrip | `powershell -ExecutionPolicy Bypass -File scripts/backup_db.ps1 -OutFile data/backups/_t021_smoke.sql` -> `scripts/restore_db.ps1 -BackupFile ... -Force` | **PASS** (exit `0`) | `18,806,562` bytes, `15 CREATE TABLE`, restored row counts + `status=ok, db=ok, pgvector=True`; smoke file deleted cleanly |
| API Container Rebuild & Schema Drift | `docker compose up -d --build api` + `docker compose exec -T api alembic check` | **PASS** (exit `0`) | Image `285MB`; `No new upgrade operations detected.` |
| API Health Check | `curl.exe -s http://localhost:8000/api/v1/health` | **PASS** (exit `0`) | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| Full Backend Suite | `docker compose exec -T api pytest tests/unit tests/integration tests/evals -q -p no:cacheprovider` | **PASS** (exit `0`) | `125 passed, 1 skipped` (`1` skipped = `@pytest.mark.live test_live_golden_dataset_evals` without `--live`) |
| Windows Watchdog Tests | `python -m unittest apps/watcher/tests/test_watcher.py` | **PASS** (exit `0`) | `Ran 6 tests in 0.283s OK` |
| Compose Validation | `docker compose config -q` | **PASS** (exit `0`) | Zero config errors |
| Git Scope Inspection | `git status --short` / `git diff --name-only HEAD` | **PASS** | Zero DEV1 edits outside `T-021` `allowed_scope` (`apps/web/**` untouched by DEV1) |
| Frontend CI Quality (`frontend-quality`) | Not executed by `dev1` | **NOT_RUN (by DEV1)** | `apps/web/**` belongs to parallel `T-020` (`dev2`); leave integrated frontend validation to `T-020`/whole-branch QA |
| Live External LLM Evaluation (`--live`) | Tested missing-key skip only (`GEMINI_API_KEY` absent) | **NOT_RUN** | Zero real API keys configured in `.env`; `--live` skip path verified cleanly |
