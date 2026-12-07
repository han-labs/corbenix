# ADR-004: Durable LangGraph Checkpointing (`AsyncPostgresSaver`) for HITL & Bounded Maker–Critic Curation

- **Status:** Accepted
- **Date:** 2026-12-06
- **Owner:** Corbenix Architecture (`T-021`)

## Context

Two core AI workflows in Corbenix have distinct reliability challenges:
1. **Inbox Mutations with Human-in-the-Loop (HITL):** When capture classification proposes mutating or deleting existing user data, execution must pause indefinitely (`approval_ttl_hours = 24`) for approval via Web UI or Telegram. In-memory pause state would vanish whenever the API container restarts or deploys.
2. **AI Tech Digest Curation:** Automated feed summarization can amplify clickbait hype ("drama") or hallucinate statistics, percentages, and unverified external links. Unbounded reflection loops, however, risk runaway token burn.

## Decision

1. **Durable LangGraph HITL Workflow (`apps/api/app/modules/inbox/graph.py`):**
   - Orchestrate Inbox capture processing with LangGraph `StateGraph` backed by `AsyncPostgresSaver` over a dedicated `psycopg` `AsyncConnectionPool` (`open_postgres_checkpointer`).
   - High-risk mutations emit a `PendingApproval` row and call LangGraph `interrupt(...)`, persisting exact graph state (`InboxGraphState`) to Postgres. Approval/rejection resumes deterministically via `Command(resume=...)` even after full container restarts (verified by `apps/api/scripts/verify_restart_hitl.ps1` and integration tests).
2. **Bounded Maker–Critic Curation (`apps/api/app/modules/digest/curator_graph.py`):**
   - Incoming RSS/Atom items pass through HTML sanitization/URL normalization (`fetcher.py`) and deterministic drama/clickbait filtering (`classify_drama_clickbait`).
   - Eligible articles enter `DigestCuratorGraph` configured with `max_revisions=1`:
     - **Maker** produces structured summary, key takeaways, reader digest body, category, and `cited_url`.
     - **Critic (`_deterministic_grounding_audit`)** verifies `cited_url` matches the canonical source URL, scans text for ungrounded external URLs, and cross-checks numeric metrics/percentages against the source article. Failed audits trigger at most one revision before clean rejection.

## Consequences

### Positive
- **Restart-Safe Approvals:** Pending HITL interrupts survive FastAPI restarts and partial upgrades without duplicating or losing task mutations.
- **Hard Ceiling Against Hallucination & Cost Spikes:** Bounding `max_revisions=1` caps worst-case LLM calls per article while achieving high clickbait rejection and zero ungrounded metric leaks in `tests/evals/test_digest_eval.py`.

### Trade-offs
- LangGraph state fields inside `InboxGraphState` must remain cleanly JSON-serializable (`dict`, `str`, `list`, primitives).
- Strict deterministic numeric auditing in Critic can occasionally reject valid rounding if the Maker rewrites numbers inconsistently with raw article phrasing, favoring precision over recall on ambiguous rewrites.
