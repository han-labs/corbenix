# Corbenix — reusable agent-ready workspace
Status: WAITING_INPUT. No business requirements, selected stack, application code or preinstalled dependencies. This is a generic software delivery workspace, not a framework. Extract once, open this root in Antigravity, follow SETUP.md, use the four external startup prompts. Provide actual SRS/brief and stack (and optional notes) to Coordinator. A clear build request authorizes execution once material blockers resolve; brainstorm-only does not.

## Roles
Coordinator (Neon High), DEV1 (Sonnet 5.5 Medium; Gemini Hydrogen XHigh fallback), DEV2 (Gemini Hydrogen XHigh), QA/Reviewer (Gemini Hydrogen XHigh recommended). Native messaging preferred only after verified handshake; mailbox is durable fallback, manual wake may be required. Model picker controls actual availability. No parallel conflicting writers.

## Source of truth
- AGENTS.md: shared engineering, UI/UX, permissions and quality rules; `.agents/agents/` role definitions; optional `.agents/skills/` and workflow shortcuts.
- inputs/: source SRS/brief, confirmed stack, PO notes. Keep original versions.
- docs/SPEC.md: requirements, architecture, interfaces, acceptance criteria and decisions; PLAN.md: milestone/task index, baseline and gates; PROJECT_STATE.md: single state/authorization; LESSONS_LEARNED.md: evidence-based improvement.
- ops/: session registry, communication, templates, task cards, per-role inbox, reports, checkpoints and evidence. Coordinator owns state, task cards and leases. Reports and messages are append-only.
- src/, frontend/, backend/, tests/, scripts/, assets/: empty optional placeholders. Adapt/remove unused placeholders after stack confirmed; do not create duplicate application layouts. No source files in template.

## Workflow
Intake → internal brainstorm → material PO questions only → SPEC/PLAN/AC → authorized bootstrap → delegated implementation + self-test/live browser → independent QA → integrate → mandatory whole-feature/branch review + full regression → handover. Daily/weekly/monthly reviews only while active or explicitly triggered; no hidden scheduler.

To reuse: copy clean archive, rename root and project name in inputs/PROJECT.md; supply new brief/stack and constraints. Do not copy prior projects' task messages, state, secrets or business-specific lessons. Interview mode: confirm permitted tools/templates and time-box; defer nonessential retrospectives, never quality gates.
