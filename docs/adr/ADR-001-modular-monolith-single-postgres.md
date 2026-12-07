# ADR-001: Modular Monolith with Single PostgreSQL 16 + pgvector Over Microservices

- **Status:** Accepted
- **Date:** 2026-12-06
- **Owner:** Corbenix Architecture (`T-021`)

## Context

Corbenix is a self-hosted Personal AI Chief of Staff & Async Agent Control Tower designed to run comfortably on a single developer machine or low-cost VPS via Docker Compose (targeting total container RSS footprint under ~1.2 GiB). The backend must coordinate lossless multimodal inbox capture, deterministic task planning, Vietnamese/technical Hybrid RAG memory, durable HITL approvals, LLM telemetry, tech digest curation, MCP bridges, and local agent watchdog alerts.

Splitting these domains early into independent microservices backed by separate datastores (for example, dedicated Qdrant/Milvus vector clusters, Redis queues, and per-service Postgres databases) introduces significant operational overhead, network hops, eventual-consistency bugs across approvals and task state, and redundant RAM consumption.

## Decision

Implement the Corbenix backend (`apps/api/`) as a **Modular Monolith** inside one FastAPI process backed by **one PostgreSQL 16 (`pgvector/pgvector:pg16`) database**, managed sequentially via Alembic (`apps/api/alembic/versions/0001`–`0005`).

Module isolation (`INV-5`) is enforced structurally and verified automatically in CI by `apps/api/tests/unit/test_module_boundaries.py`:
- Business domains live in self-contained modules under `apps/api/app/modules/` (`agent_config`, `approvals`, `digest`, `inbox`, `mcp`, `memory`, `planning`, `telemetry`, `watchdog`).
- A module **must never** import another module's `models` or `repository`. Cross-module interaction occurs strictly through public service facades or injected callbacks (for example `set_progress_reporter` and `set_approval_notifier`).
- `apps/api/app/core/` must remain domain-agnostic and never import from `app.modules.*`.

## Consequences

### Positive
- **Single ACID Transaction Boundary:** Writes spanning `InboxRaw`, extracted `Task`/`ContextItem` records, `PendingApproval`, and telemetry cost logs commit or roll back atomically.
- **Simple Backup, Restore & Ops:** A single `pg_dump` / `psql` workflow (`scripts/backup_db.ps1`, `scripts/restore_db.ps1`) backs up operational tables, vector indexes, and LangGraph checkpoints together.
- **Low Resource Footprint:** Eliminates inter-service serialization overhead and extra database runtimes while keeping all domain code testable in-process.
- **Preserved Extraction Seams:** Strict AST-checked module boundaries mean any high-throughput domain (such as Digest scraping or Watchdog fan-out) can later be split into a separate process without refactoring internal data ownership.

### Trade-offs
- Independent horizontal scaling of individual backend modules is deferred; all API endpoints share one FastAPI worker pool (`--workers 1` in Compose dev/self-host).
- Cross-module coupling still requires disciplined PR review and CI execution of `test_module_boundaries.py` to keep seams clean.
