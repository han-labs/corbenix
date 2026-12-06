

---
### [2026-12-06 12:22 +07:00] Coordinator → Dev1 (`ASSIGNMENT` — `T-012` rev 1, lease_gen 1)
- **Task card:** `ops/tasks/T-012.md`
- **Scope:** `apps/api/**`, `scripts/seed_demo.py`, `ops/reports/T-012-dev.md`
- **Summary:** Wave 6 Backend (Contract v1.3): Alembic `0004_agent_integrations_and_digest_3d`, Telegram quick config + `POST /api/v1/agent-config/test-telegram`, `tool_integrations` JSONB on `AgentConfig`, `GET /api/v1/telemetry/ai-surfaces`, 3-day Digest retention (`DIGEST_RETENTION_DAYS = 3`) + concise 4-item seed in `scripts/seed_demo.py`.
- **Execution:** Please ACK, implement, run Alembic upgrade + `alembic check` + `pytest`, rebuild `corbenix-api`, run `python scripts/seed_demo.py --reset`, write `ops/reports/T-012-dev.md`, and message Coordinator when done.
