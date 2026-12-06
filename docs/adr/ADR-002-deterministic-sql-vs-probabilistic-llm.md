# ADR-002: Strict Separation Between Deterministic SQL State and Probabilistic LLM Extraction

- **Status:** Accepted
- **Date:** 2026-12-06
- **Owner:** Corbenix Architecture (`T-021`)

## Context

LLM-driven productivity tools frequently lose trust when probabilistic model behavior is allowed to manage canonical application state directly — for example, computing task priorities in prompts, mutating deadlines silently without auditability, counting monthly API budgets approximately, or losing captured notes when extraction output fails JSON schema validation.

Corbenix serves as an engineering workstation control tower where **Zero-Drop Inbox** guarantees (`>= 95%` recall), predictable planning rules, strict HITL gating, and honest cost observability are core invariants.

## Decision

Partition responsibilities cleanly between **probabilistic LLM computation** and **deterministic SQL/Python system rules**:

1. **LLM Scope (`apps/api/app/core/llm_router.py`):**
   - Models (`GeminiProvider`, `GroqProvider`, `OpenRouterProvider`, `OpenAICompatibleProvider`, `StubProvider`) perform strictly bounded tasks: unstructured Inbox text/intent extraction, semantic embedding (`768`-d), Digest article synthesis/curation, and grounded Memory Q&A.
   - Prompts are stored in versioned YAML templates (`apps/api/app/prompts/`), hashed with SHA-256, and verified against Pydantic output schemas.
   - Every provider call is metered into `TelemetryRecorder` (`AgentTrace`, `LlmUsageLog`).
2. **Deterministic Code & SQL Scope:**
   - **Lossless Persistence:** Raw captures (`InboxRaw`) and attachments are committed to PostgreSQL *before* LangGraph extraction runs; guardrail checks (`apps/api/app/modules/inbox/guardrail.py`) trigger bounded repair rather than silent drops.
   - **Planning & Triage (`PlanningService`):** Tier 1 daily focus slots, backlog queries, overload day flags, and stale task warnings are computed deterministically in SQL queries, never hallucinated by an LLM.
   - **Safety & Policy:** Injection defense, URL validation, `PendingApproval` transitions, `PermissionPolicy`, and `hmac.compare_digest` bearer auth (`app/core/security.py`) never rely on LLM judgment.

## Consequences

### Positive
- **Deterministic Regression & Offline Eval Suite:** Using `StubProvider` with rule hooks, the entire CI suite and `scripts/run_benchmarks.py` validate invariants, extraction repair, injection defense, and grounding deterministically at \$0 cost.
- **No Silent State Corruption:** Existing user tasks and calendar expectations are never modified by model drift without passing validation and explicit human approval.
- **Exact FinOps Attribution:** Token usage and estimated USD spend come from structured router telemetry rows in PostgreSQL rather than estimates inside prompts.

### Trade-offs
- Requires maintaining explicit deterministic guardrails alongside prompt templates (such as Vietnamese phrase normalizers and URL/numeric grounding checks).
- New capture intents require coordinated updates to both the YAML prompt schema and downstream deterministic validator logic.
