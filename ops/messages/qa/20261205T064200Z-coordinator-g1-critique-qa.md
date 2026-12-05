# Message
- id: 20261205T064200Z-coordinator-g1-critique-qa
- type: REQUEST
- from: COORDINATOR
- to: QA
- created_at_utc: 2026-12-05T06:42:00Z
- task: G1-CRITIQUE-QA
- plan_revision: 0
- lease_generation: N/A
- actual_worker_id: bf30525b-f8fe-4b1b-a152-33bddb5ef743
- reply_to: none
- correlation_id: g1-critique-20261205
- delivery: NATIVE_SENT

## Summary / action requested
Gate G1 READ-ONLY independent critical review (NO source edits, NO scaffolding, NO dependency installs).
Read `inputs/srs/corbenix_srs_v1.0.md` and `inputs/NOTES.md`.

Challenge the SRS independently as QA/Reviewer BEFORE Coordinator asks PO:
1. **Ambiguities, contradictions, and hidden assumptions** in BR-01..BR-05, NFRs, and Phase 1–3 DoD (e.g., untestable criteria like "2 weeks stability", vague rules like Tier-1 selection formula, overload threshold, daily rhythm times, life-area taxonomy lock-in, image/audio storage, Telegram vs Web HITL parity, local vs live LLM testing & eval reproducibility).
2. **Security, privacy, and data-integrity gaps** (local Bearer Token UX on PWA/iPhone, single-user vs `user_id` readiness, prompt injection from forwarded messages / RSS articles / MCP tools, image/voice PII retention).
3. **Filter into two crisp buckets:**
   - **Auto-resolvable best-practice defaults** (do NOT waste PO's time).
   - **Top material PO-only decisions** (ranked by impact, with 2–3 concise options & recommendation).

## References / evidence
- `inputs/srs/corbenix_srs_v1.0.md`
- `inputs/NOTES.md`
- `inputs/TECH_STACK.md`

## Blockers / next step / ACK requested
Write your concise critique to `ops/messages/coordinator/20261205T064500Z-qa-g1-critique.md` (append-only) AND reply natively via `send_message` to Coordinator `39d038bd-0be2-4b67-b399-ef97c4f9640b` with `correlation_id: g1-critique-20261205`. Do NOT write any application code.
