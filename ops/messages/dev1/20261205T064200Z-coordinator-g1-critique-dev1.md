# Message
- id: 20261205T064200Z-coordinator-g1-critique-dev1
- type: REQUEST
- from: COORDINATOR
- to: DEV1
- created_at_utc: 2026-12-05T06:42:00Z
- task: G1-CRITIQUE-DEV1
- plan_revision: 0
- lease_generation: N/A
- actual_worker_id: bce67950-0c3e-4f68-9e08-826004f1ea6d
- reply_to: none
- correlation_id: g1-critique-20261205
- delivery: NATIVE_SENT

## Summary / action requested
Gate G1 READ-ONLY internal discovery & critique (NO source edits, NO scaffolding, NO dependency installs).
Read `inputs/srs/corbenix_srs_v1.0.md` and `inputs/NOTES.md`.

Provide a concise, high-signal technical critique from DEV1's perspective (complex domain invariants, state machines, concurrency, security, difficult integrations):
1. **Standard best-practice defaults we can auto-resolve** without bothering PO (give exact recommended default).
2. **Material unresolved domain / architectural / security decisions** that MUST be confirmed by PO (e.g., deterministic Tier-1 ranking/tie-break & overload threshold definitions, Zero-Drop guardrail & retry/fallback behavior when LLM fails, HITL trigger boundaries & expiry/idempotency, Windows Watcher hook reality & stalled detection, data/image storage & privacy, Phase scope / API key availability).
3. **Top 3–5 implementation risks / invariants** to bake into SPEC before Phase 1 coding.

## References / evidence
- `inputs/srs/corbenix_srs_v1.0.md`
- `inputs/NOTES.md`
- `inputs/TECH_STACK.md`

## Blockers / next step / ACK requested
Write your concise critique to `ops/messages/coordinator/20261205T064500Z-dev1-g1-critique.md` (append-only) AND reply natively via `send_message` to Coordinator `39d038bd-0be2-4b67-b399-ef97c4f9640b` with `correlation_id: g1-critique-20261205`. Do NOT write any application code.
