# Lessons Learned and Continuous Improvement

Purpose: repository-local, evidence-based learning across sessions. No claims of model retraining or automatic cross-project memory. Read relevant validated lessons before planning, coding and review.

## Validated lessons
| ID / date | Context and observed issue / PO feedback | Evidence / occurrence | Root cause | Prevention / concrete action | Owner / validation / status |
|---|---|---|---|---|---|
| L-001 / 2026-12-05 | During G0 startup, Coordinator spawned native custom subagents (`dev1`/`dev2`/`qa`) before checking whether PO had already opened standalone role chats; those custom subagents also lacked write/terminal tools and could not select distinct per-role models. PO clarified that 4 standalone chats (`Coordinator`, `Dev1`, `Dev2`, `Reviewer`) are the canonical role sessions. | 1 occurrence (`ops/SESSIONS.md`, `ops/messages/coordinator/*REGISTER*`). After killing the 3 duplicate subagents, bidirectional `send_message` to standalone conversation IDs auto-woke all 3 idle chats (`hs-standalone-dev1-01`, `hs-standalone-dev2-01`, `hs-standalone-qa-01`). | Assumed custom subagents should be spawned immediately rather than reconciling standalone chat registrations in `ops/messages/coordinator/` first. | Always check `ops/messages/coordinator/` and `ops/SESSIONS.md` for registered standalone conversation IDs first; dispatch all coding and QA work strictly to the 3 standalone role chats (`Dev1`, `Dev2`, `Reviewer`) — NEVER launch subagents to substitute for them. | Coordinator / Validated & PO-reaffirmed 2026-12-05 / ACTIVE |
| L-002 / 2026-12-05 | After an Antigravity server restart (01:52 -> 13:39), `send_message` to the 3 standalone chats returned `Message sent`, but none of the 3 woke up within 90s even though all 3 had auto-woken in 8–38s prior to restart. | 1 occurrence (`ops/messages/{dev1,dev2,qa}/20261205T064200Z-coordinator-g1-critique-*.md` had no reply after 90s). | Standalone top-level chats appear unloaded/cold after a server restart until touched/reloaded once. | Before dispatching G2 write leases after a server restart, run a quick read-only liveness check with `Dev1`, `Dev2`, and `Reviewer` (and ask PO to touch/open any cold tab once if needed) before issuing write leases. | Coordinator / Observed 2026-12-05 / ACTIVE |

Capture meaningful corrections, repeated failures and successful preventions. Distinguish confirmed root causes from hypotheses. Deduplicate recurring mistakes and track actual occurrence rather than invent counts. Apply relevant validated lessons to next task/test/review; verify effectiveness and update status.

## Confirmed PO preferences
| Date | Preference / instruction | Context / source | Scope / status |
|---|---|---|---|
| 2026-12-05 | Use the 4 PO-configured standalone workspace chats (`Coordinator` Neon High, `Dev1` Sonnet 5.5 Medium -> Hydrogen XHigh fallback, `Dev2` Hydrogen XHigh, `Reviewer/QA` Hydrogen XHigh) as the sole active role instances; dispatch work directly to them via native `send_message` + mailbox and NEVER launch subagents to replace them for coding/review. | PO messages on 2026-12-05 (`corbenix` setup & pre-G2 briefing). | Workspace orchestration / CONFIRMED |
| 2026-12-05 | Partition features into maximally independent, non-overlapping file scopes so `Dev1` and `Dev2` work in parallel without merge/file conflicts; Coordinator inspects outputs, evaluates quality, and reports/discusses with PO when needed. | PO directive #4 on 2026-12-05. | Planning & delegation / CONFIRMED |
| 2026-12-05 | Use `ui-ux-pro-max` as a UX/accessibility/layout reference, while keeping the target UI style strictly clean, uncluttered, harmonious medieval-vintage light theme incorporating PO's official Corbenix castle-corner logo (`assets/logo-corbenix-official.jpg`). | PO directives #2 & #3 on 2026-12-05 + uploaded logo. | Brand & UI / CONFIRMED |
| 2026-12-05 | Token-saving QA cadence: prioritize thorough Developer self-testing (automated unit/integration/build PLUS mandatory real browser testing for UI tasks) with direct Coordinator diff/evidence audit; minimize intermediate per-task Reviewer calls to save tokens, reserving standalone Reviewer primarily for the mandatory integrated Whole-Branch Review (`G5-WBR`) before `DELIVERED`. | PO instruction on 2026-12-05T18:07+07:00. | QA cadence & token budget / CONFIRMED |

Record only confirmed preferences; label inferred suggestions as hypotheses until confirmed. Never store secrets, private data or irrelevant traits. Current requirements and shared security/permission rules take precedence.

## Weekly retrospective
At each actual weekly review record period, evidence, what worked, repeated defects and frequency, root causes, PO corrections, proposed prevention with owner/measure, prior action effectiveness and follow-up. Ask independent Reviewer when useful. No fabricated activity for idle weeks.

## Monthly review
Record period, trends from weekly reviews, recurring issues, unresolved/ineffective actions, confirmed preference patterns, stale/conflicting lessons to retire, prioritized process improvements and validation plan. Propose significant changes to shared rules/role instructions for PO approval. Do not silently expand permissions or scope.

## Daily check
Daily operational status and actual review dates live in PROJECT_STATE, not duplicated here. These rhythms run when Coordinator is active or explicitly triggered; no scheduler is configured by Markdown.
