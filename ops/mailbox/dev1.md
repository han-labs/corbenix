

---
### [2026-12-06 12:22 +07:00] Coordinator → Dev1 (`ASSIGNMENT` — `T-012` rev 1, lease_gen 1)
- **Task card:** `ops/tasks/T-012.md`
- **Scope:** `apps/api/**`, `scripts/seed_demo.py`, `ops/reports/T-012-dev.md`
- **Summary:** Wave 6 Backend (Contract v1.3): Alembic `0004_agent_integrations_and_digest_3d`, Telegram quick config + `POST /api/v1/agent-config/test-telegram`, `tool_integrations` JSONB on `AgentConfig`, `GET /api/v1/telemetry/ai-surfaces`, 3-day Digest retention (`DIGEST_RETENTION_DAYS = 3`) + concise 4-item seed in `scripts/seed_demo.py`.
- **Execution:** Please ACK, implement, run Alembic upgrade + `alembic check` + `pytest`, rebuild `corbenix-api`, run `python scripts/seed_demo.py --reset`, write `ops/reports/T-012-dev.md`, and message Coordinator when done.


---
### [2026-12-06 14:44 +07:00] Coordinator → Dev1 (`ASSIGNMENT` — `T-014` rev 1, lease_gen 1, branch `feat/phase2-watcher-mcp`)
- **Task card:** `ops/tasks/T-014.md`
- **Plan:** `docs/PLAN_PHASE2.md` (Contract v2.0)
- **Scope:** `apps/api/app/modules/mcp/**`, `apps/api/mcp_servers.json`, `apps/api/app/agent_routers.py`, `apps/api/tests/unit/test_mcp_policy.py`, `apps/api/tests/integration/test_mcp_server_client.py`, `ops/reports/T-014-dev.md`
- **Summary:** Phase 2 Feature 2.2 — Bidirectional MCP Server (Streamable HTTP JSON-RPC 2.0 `POST /api/v1/mcp`, `GET /api/v1/mcp/tools`, 4 read/auto tools + `propose_task_update` HITL-only write tool), External MCP Client Registry (`apps/api/mcp_servers.json`, `GET /api/v1/mcp/servers`, `POST /api/v1/mcp/servers/{id}/ping`) with default-deny `read=Auto / write=Ask` Permission Policy, and `stdio_bridge.py`.
- **Execution:** Strictly stay inside allowed scope (Dev2 is running `T-015` in parallel on `modules/watchdog/**`, `core_routers.py`, and `apps/watcher/**`). Please ACK, implement, run unit/integration pytest + `INV-5` boundary tests, write `ops/reports/T-014-dev.md`, and notify Coordinator.


---
### [2026-12-06 15:15 +07:00] Coordinator → Dev1 (`ASSIGNMENT` — `T-017` rev 1, lease_gen 1, branch `feat/phase2-watcher-mcp`)
- **Task card:** `ops/tasks/T-017.md`
- **Scope:** `apps/api/app/channels/telegram_bot.py`, `apps/api/app/agent_routers.py`, `apps/api/Dockerfile`, `docker-compose.yml`, `apps/api/tests/integration/test_phase2_e2e.py`, `scripts/verify_phase2.ps1`, `ops/reports/T-017-dev.md`
- **Summary:** Phase 2 Wave 2 Backend Integration Wiring: `bot.send_watchdog_alert` + `set_watchdog_notifier`, `mcp.set_progress_reporter` -> `WatchdogService.record_event`, Docker mount for `mcp_servers.json`, full `test_phase2_e2e.py`, and host verification script `scripts/verify_phase2.ps1` (Watcher RSS `<30MB`, stack RSS `<=1.2GB`, live hook & MCP smoke).
- **Execution:** Strictly stay inside allowed scope (DEV2 is running `T-016` in parallel strictly in `apps/web/**`). Please ACK, implement, rebuild `corbenix-api`, run full pytest + `verify_phase2.ps1`, write `ops/reports/T-017-dev.md`, and notify Coordinator.


---
### [2026-12-06 16:20 +07:00] Coordinator → Dev1 (`ASSIGNMENT` — `T-018` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-018.md`
- **Plan:** `docs/PLAN_PHASE3.md` (Contract v3.0)
- **Scope:** `apps/api/alembic/versions/0005_digest_sources_and_grounding.py`, `apps/api/app/modules/digest/**`, `apps/api/app/prompts/digest_{maker,critic}.yaml`, `apps/api/app/agent_routers.py`, `apps/api/tests/unit/test_digest_curator.py`, `apps/api/tests/evals/test_digest_eval.py`, `ops/reports/T-018-dev.md`
- **Summary:** Phase 3 Feature 3.1 — AI-Focused Clean Tech Digest: Alembic `0005` (`digest_sources` seeded with 6 AI engineering/research RSS feeds + `digest_items.{embedding,citation_grounded}`), async RSS/Atom fetcher with URL+vector dedup, Maker–Critic LangGraph (drama filter, citation grounding verifier, max 1 revision loop, drops ungrounded drafts), `GET/POST/PATCH/DELETE /api/v1/digest/sources`, `POST /api/v1/digest/refresh`, daily scheduled job, and `test_digest_eval.py` (`>= 98%` Citation Grounding Rate).
- **Execution:** Strictly stay inside allowed scope (DEV2 is running `T-019` in parallel on `pyproject.toml`, `core/{logging_config,token_budget}.py`, `main.py`, and `modules/memory/**`). Please ACK, implement, run migration + tests + evals, write `ops/reports/T-018-dev.md`, and notify Coordinator.


---
### [2026-12-06 16:36 +07:00] Coordinator → Dev1 (`ASSIGNMENT` — `T-021` rev 1, lease_gen 1, branch `feat/phase3-digest-rag-selfhost`)
- **Task card:** `ops/tasks/T-021.md`
- **Scope:** `docs/adr/**`, `docs/BENCHMARKS.md`, `.github/workflows/ci.yml`, `scripts/backup_db.ps1`, `scripts/restore_db.ps1`, `scripts/run_benchmarks.py`, `apps/api/Dockerfile`, `README.md`, `.env.example`, `ops/reports/T-021-dev.md`
- **Summary:** Phase 3 Feature 3.2 Open-Source Self-Host Packaging: 5 ADRs (`docs/adr/ADR-001..005.md`), GitHub Actions CI, `pg_dump`/`psql` backup & restore scripts, `scripts/run_benchmarks.py` + `docs/BENCHMARKS.md` with real measured metrics + `--live` Gemini/Groq/Ollama mode, multi-stage `apps/api/Dockerfile`, and updated `README.md` + `.env.example`.
- **Execution:** Strictly stay inside allowed scope (DEV2 is running `T-020` in parallel strictly in `apps/web/**`). Please ACK, implement, verify multi-stage build + full pytest + benchmark runner + backup script, write `ops/reports/T-021-dev.md`, and notify Coordinator.
