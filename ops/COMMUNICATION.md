# Inter-agent communication protocol

## Native first, shared files always
Nếu có native agent messaging thật, Coordinator dùng session/worker ID đã kiểm chứng hoặc `@name` trong swarm board. Gửi ngắn gọn task ID + đường dẫn task/message, yêu cầu ACK. DEV1/DEV2/QA có thể gửi Coordinator trực tiếp; trao đổi peer về interface/dependency, nhưng quyết định scope/ownership vẫn qua Coordinator. Không tự nhận đã giao việc chỉ vì viết file.

Native `/swarm` là team được tạo bởi công cụ, không chứng minh có thể nhắn vào 4 chat độc lập trước đó. Nếu không có quyền gửi vào các chat ấy, dùng file mailbox. Coordinator ghi message, báo rõ role cần wake. Worker đọc inbox khi được kích hoạt; không hứa file tự đánh thức chat, không polling vô hạn, không tự tạo cron hoặc gửi secret.

## Durable mailbox
- Message đặt trong `ops/messages/<recipient>/` (coordinator, dev1, dev2, qa). File mới duy nhất: `<UTC-compact>-<sender>-<task-or-general>-<unique>.md`. Dùng suffix tránh collision, không overwrite. Gửi nhiều người thì một file mỗi recipient và cùng correlation ID.
- Nội dung theo `ops/templates/MESSAGE.md`. Message bất biến; reply/ACK là file mới với `reply_to` và task ID. Agent đọc message chưa được ACK, kiểm tra task revision và state. Không thực thi lại task nếu đã ACK/completed; kiểm tra ownership trước thay đổi. Nếu stale/cancelled, gửi ACK_STALE, không code.
- Sender ghi delivery = NATIVE_SENT (chỉ khi tool báo thành công) hoặc FILE_QUEUED. Recipient ACK mới chứng minh đã nhận. Không cần đổi file cũ để đánh dấu đã đọc; tìm ACK có reply_to tương ứng. Nếu native thất bại vẫn lưu file và ghi FILE_QUEUED. Không tự động giả ACK.
- Coordinator reconcile queue và registry mỗi lượt; ưu tiên BLOCKED/FAIL, dependency unblocking, review, rồi ASSIGN mới. Nếu worker idle mà chưa ACK, yêu cầu người dùng kích hoạt đúng chat hoặc dùng native nếu hỗ trợ. Native board không thay thế task/evidence trên disk.

## Message types
REGISTER, PING, PONG, ASSIGN, ACK, ACK_STALE, PROGRESS, REQUEST, BLOCKED, REVIEW_READY, QA_RESULT, REWORK, CHANGE, CANCEL, HANDOFF, QUOTA_SWITCH. Coordinator là đầu mối duy nhất phát ASSIGN/REWORK/CANCEL và thay đổi ownership. Dev/QA có thể đề nghị việc hoặc chuyển lại task, không tự chuyển chủ sở hữu.

## Model quota fallback (DEV1)
Khi Sonnet hết usage: lưu checkpoint (task ID/rev, done/remaining, files, diff/commit, tests, open questions, constraints); gửi QUOTA_SWITCH nếu còn lượt. Không tự báo done. Chuyển model qua picker sang Hydrogen Extra High nếu có quyền chính thức; nếu không, Coordinator/user chọn model và resume cùng role. Nếu Sonnet dừng đột ngột, Coordinator kiểm tra workspace/diff/task/messages, ghi checkpoint phục hồi, xác minh worker cũ đã dừng rồi cấp tiếp ownership. Model mới đọc AGENTS, state, task, messages, checkpoint; không làm lại từ đầu hoặc ghi đè diff. Ghi actual model, chạy lại kiểm tra cần thiết. Không giả định prompt đổi model hoặc quyền/quota luôn có sẵn.

## Read-only handshake and native routing
1. Register actual role/model/workspace, native ID if exposed, send/receive capability. Coordinator sends PING (no write assignment), worker ACKs with same correlation ID, then sends PONG; Coordinator ACKs. Record verified direction(s), actual route and timestamp in SESSIONS. Check reverse delivery too. REGISTER/PING/PONG are non-writing messages.
2. If independent chats cannot be addressed, choose native custom children (or swarm workers) as the active role instances, if available and PO permits. First retire/idle any competing standalone instance. Native children may auto-wake on message; arbitrary independent chats are not proven to do so. Verify actual model choice; if exact model unavailable, report and request selection, do not mislabel.
3. Every ASSIGN/REWORK/CANCEL includes task ID, revision, lease generation and active worker ID (UNKNOWN only in manual mode with explicit role/session identity). ACK binds that lease. Before writing, verify own lease still current; stop on CANCEL or stale revision/generation. Reclaim only after actual stop/ACK or verified termination, never mere timeout. For isolated worktree collect and review diff before cleanup. A new model/session gets a new lease generation; preserve current work.
4. Prefer event-driven return via native messaging; file-only mode requires invocation/manual wake. Coordinator sends a compact handoff naming chat, task, file path and exact next action. No claim that file writes trigger background execution. All agents may send REQUEST/BLOCKED/PROGRESS; only Coordinator grants ownership. No secret material in messages.
