# Setup — Antigravity (version/account dependent)
Extract and open exactly the corbenix root. No application code, runtime, dependency, Git history or SRS bundled. Use the four startup prompts supplied separately. Select Coordinator Neon High; DEV1 Sonnet 5.5 Medium (fallback Gemini Hydrogen XHigh); DEV2 Gemini Hydrogen XHigh; QA Gemini Hydrogen XHigh (recommended). Names/effort are requested targets, verify actual picker. Do not assume prompts can select models.

## Native orchestration vs four standalone conversations
Use Software Engineering layout if available and check Customizations. Start Coordinator with its prompt, then register the three roles via verified native messaging or standalone prompts. Test read-only bidirectional handshake per ops/COMMUNICATION.md. Native custom children are discoverable under `.agents/agents/`; standard parent + role instructions is fallback if custom role loader fails. Native subagents use actual conversation IDs; supported idle children can wake on messages. `/swarm` creates its own team/board; use if supported, configure named roles and model choices when available. It is NOT proven to attach to arbitrary already-open chats. Choose a single active instance per role; do not run native and manual writers simultaneously. If native route unavailable, four standalone chats + durable mailbox + manual wake is safe but not fully automatic. Record actual capability. Verify model choice before implementation; avoid undocumented tool names/model IDs. Custom role YAML uses inherit, not hard-coded picker labels.

## UI/UX Pro Max — optional, not bundled
Inspect upstream source/license and current installation instructions (https://github.com/nextlevelbuilder/ui-ux-pro-max-skill). For applicable UI projects, verify installed `.agents/skills/ui-ux-pro-max/SKILL.md` or actual discovered path, read skill and record design decisions. Older workspace suggested `npm install -g ui-ux-pro-max-cli` then `uipro init --ai antigravity`; do not execute automatically, verify current upstream and PO permissions first. Prefer workspace-local installation if supported. No installation before intake gate. If absent, disclose and apply AGENTS UI baseline.

## Permissions and live browser
Use normal sandbox/Auto where available; no unrestricted Turbo or global permission changes as a requirement. Allow routine local workspace commands within existing policy. Explicit approval for consequential/external actions. In Settings > Browser (if exposed), permit needed localhost/127.0.0.1 URLs only. Use built-in browser or `/browser` on supported surfaces; Chrome backend may need remote debugging/connection approval; consult current docs. Use separate clean profile, disposable data, no sensitive signed-in sites. Validate local browser during authorized verification, or record unavailable and delegate actual browser check. No fake PASS.

## Sources (verify current version)
- https://antigravity.google/docs/subagents
- https://antigravity.google/docs/swarm/
- https://antigravity.google/docs/rules/
- https://antigravity.google/docs/skills
- https://antigravity.google/docs/agent-settings
- https://antigravity.google/docs/browser
- https://antigravity.google/docs/settings

No scheduler, MCP bridge, external tool or automatic model switch is installed by Markdown. Archive checked statically, not executed in Antigravity.
