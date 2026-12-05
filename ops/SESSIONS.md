# Session registry
Coordinator điền theo khả năng thực tế của Antigravity; không giả mạo conversation ID hoặc quyền gửi tin.

| Role | Target model | Actual model / effort | Conversation / worker ID (if exposed) | Transport | Status |
|---|---|---|---|---|---|
| COORDINATOR | Neon High | Gemini 4 Neon (High) | `39d038bd-0be2-4b67-b399-ef97c4f9640b` | NATIVE_VERIFIED | REGISTERED (SOLE ACTIVE / IDLE / WAITING_INPUT) |
| DEV1 | Sonnet 5.5 Medium → Gemini Hydrogen XHigh | Gemini 4 Hydrogen (XHigh) *(switched via QUOTA_SWITCH from Claude Sonnet 5.5 Medium at 2026-12-05T13:18Z)* | `bce67950-0c3e-4f68-9e08-826004f1ea6d` | NATIVE_VERIFIED (peer auto-wake + FILE_MAILBOX) | ACTIVE (T-004 rev 3, lease gen 2) |
| DEV2 | Gemini Hydrogen XHigh | Gemini 4 Hydrogen (XHigh) | `5e8459d6-d4cd-47c1-9118-dd597fd0da62` | NATIVE_VERIFIED (peer auto-wake + FILE_MAILBOX) | REGISTERED (SOLE ACTIVE / IDLE / WAITING_INPUT) |
| QA | Gemini Hydrogen XHigh (proposed) | Gemini 4 Hydrogen (XHigh) | `bf30525b-f8fe-4b1b-a152-33bddb5ef743` | NATIVE_VERIFIED (peer auto-wake + FILE_MAILBOX) | REGISTERED (SOLE ACTIVE / IDLE / WAITING_INPUT) |

## Verified capabilities, routes, and handshake evidence (2026-12-04T18:50–18:51Z)
- **Workspace:** `c:\Users\huynh\Study\Ideas Project\corbenix` (no `.git` repository initialized yet; zero source/application files or dependencies).
- **Active leases:** None (Gate G0: `WAITING_INPUT`, `plan_revision: 0`, `lease_generation: N/A`).
- **Topology:** 4 PO-created standalone conversations in Antigravity (`Coordinator`, `Dev1`, `Dev2`, `Reviewer`). Bidirectional native peer messaging (`send_message` by verified conversation ID) **automatically wakes idle standalone chats** and delivers replies back to Coordinator automatically, paired with durable disk mailbox files under `ops/messages/`.
- **COORDINATOR (`39d038bd-0be2-4b67-b399-ef97c4f9640b`):**
  - Capabilities: `read_file`, `write_file`, `edit_file`, `run_command` (PowerShell sandbox), `send_message` (peer auto-wake verified), `invoke_subagent` (incl. `browser`), `search_web`.
  - UI/UX Pro Max skill: **NOT installed** in current skill list (will apply `AGENTS.md` UI baseline unless installed with PO approval).
- **DEV1 (`bce67950-0c3e-4f68-9e08-826004f1ea6d`, Claude Sonnet 5.5 Medium):**
  - Handshake `hs-standalone-dev1-01`: REGISTER (`ops/messages/coordinator/20261205T0138-dev1-REGISTER.md`) → Coordinator PING (`ops/messages/dev1/20261204T185000Z-coordinator-general-ping-standalone01.md` + `send_message` at `18:50:33Z`) → auto-woken PONG (`ops/messages/coordinator/20261204T1851-dev1-PONG.md` + native reply at `18:50:41Z`) → Coordinator ACK (`ops/messages/dev1/20261204T185100Z-coordinator-general-ack-standalone01.md` at `18:50:54Z`).
  - Capabilities: `read_file`, `write_file`/`edit_file`, `run_command` (PowerShell), `send_message`, `invoke_subagent` (incl. `browser` subagent, untested until an authorized local UI exists), `search_web`.
  - Quota fallback rule: On Sonnet quota exhaustion, save checkpoint, send `QUOTA_SWITCH`, switch model via picker to Gemini Hydrogen XHigh (with PO/Coordinator confirmation), resume same role/task after lease verification.
- **DEV2 (`5e8459d6-d4cd-47c1-9118-dd597fd0da62`, Gemini 4 Hydrogen XHigh):**
  - Handshake `hs-standalone-dev2-01`: REGISTER (`ops/messages/coordinator/20261204T183939Z-dev2-general-register-01.md`) → Coordinator PING (`ops/messages/dev2/20261204T185000Z-coordinator-general-ping-standalone02.md` + `send_message` at `18:50:33Z`) → auto-woken PONG (`ops/messages/coordinator/20261204T185053Z-dev2-general-pong-01.md` + native reply at `18:51:11Z`) → Coordinator ACK (`ops/messages/dev2/20261204T185130Z-coordinator-general-ack-standalone02.md` at `18:51:30Z`).
  - Capabilities: `read_file`, `write_file`/`edit_file`, `run_command` (PowerShell), `manage_task`, `send_message`, `invoke_subagent` (incl. `browser` subagent, untested until an authorized local UI exists).
- **QA (`bf30525b-f8fe-4b1b-a152-33bddb5ef743`, Gemini 4 Hydrogen XHigh):**
  - Handshake `hs-standalone-qa-01`: REGISTER (`ops/messages/coordinator/20261204T184122Z-qa-general-register-01.md`) → Coordinator PING (`ops/messages/qa/20261204T185000Z-coordinator-general-ping-standalone03.md` + `send_message` at `18:50:33Z`) → auto-woken PONG (`ops/messages/coordinator/20261204T185041Z-qa-general-pong-01.md` + native reply at `18:51:04Z`) → Coordinator ACK (`ops/messages/qa/20261204T185120Z-coordinator-general-ack-standalone03.md` at `18:51:15Z`).
  - Capabilities: `read_file`, `write_file`/`edit_file` (reports/mailbox only unless granted narrow exclusive fix lease), `run_command`, `send_message`, `invoke_subagent` (incl. `browser` subagent, untested until an authorized local UI exists).
- **Retired duplicate instances (2026-12-04T18:49Z):** Earlier read-only native custom subagents `b6388198-7a2c-43bc-91f4-0d50bfdbdb07` (dev1), `07f5fdb7-ce53-4998-8715-2dcc537e4cb7` (dev2), `e628b1f4-a483-4840-9589-dabb22a9123a` (qa) were permanently killed via `manage_subagents(kill_all)`. Each role has exactly one active instance.

Transport: NATIVE_VERIFIED / FILE_MAILBOX / MANUAL_WAKE. Agent gửi REGISTER kèm role, actual model nếu biết, khả năng send/receive, workspace. Coordinator ghi registry. Không thể tự đọc model thì ghi UNKNOWN và nhờ user kiểm tra picker; không đoán. Không chạy trùng task khi tạo worker mới.

Each logical role has at most one active writer/worker lease. Record actual workspace, branch, task, generation and last ACK. Native child or swarm worker may replace a standalone chat, never duplicate it. UNKNOWN is acceptable until verified.
