import { Bot, Shield } from "lucide-react";
import type { WatcherSessionSummary } from "../types/corbenix";
import { formatVnDateTime } from "../utils/format";

interface AgentsStationViewProps {
  mode: string;
  sessions: WatcherSessionSummary[];
}

const SESSION_STATUS_LABELS: Record<WatcherSessionSummary["status"], string> = {
  running: "Đang chạy",
  waiting_approval: "Chờ bạn duyệt",
  done: "Hoàn thành",
  error: "Gặp lỗi",
  stalled: "Tạm dừng",
};

export function AgentsStationView({ mode, sessions }: AgentsStationViewProps) {
  const isStandby = mode === "phase2_standby" || sessions.length === 0;

  return (
    <div className="space-y-6">
      <header className="pb-5 manuscript-divider border-t-0 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[26px] leading-tight font-semibold text-iron-ink">
            Trạm tác tử
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Theo dõi các phiên trợ lý tự động chạy nền trên máy tính cá nhân.
          </p>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-aged-stone bg-parchment px-3.5 py-1 text-sm font-medium text-castle-slate">
          <Shield className="w-4 h-4 text-gold-ink" aria-hidden="true" />
          <span>
            {isStandby ? "Chế độ chờ Giai đoạn 2" : `${sessions.length} phiên đang mở`}
          </span>
        </span>
      </header>

      {isStandby ? (
        <section className="ivory-card p-7 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-lg bg-parchment border border-aged-stone text-castle-slate shrink-0">
              <Bot className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
                Trạm đang ở trạng thái chờ trung thực
              </h2>
              <p className="text-sm text-muted-stone leading-relaxed max-w-2xl">
                Kết nối trực tiếp với các tác tử lập trình trên Windows (như Codex hoặc Antigravity)
                sẽ được kích hoạt ở Giai đoạn 2. Hiện tại hệ thống không chạy tiến trình nền nào
                và không hiển thị phiên giả lập.
              </p>
            </div>
          </div>
        </section>
      ) : (
        <ul className="space-y-3.5">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="ivory-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-base font-semibold text-iron-ink break-words">
                  {session.tool_name} · {session.project_name ?? session.session_key}
                </p>
                {session.summary && (
                  <p className="text-sm text-muted-stone break-words">{session.summary}</p>
                )}
              </div>

              <div className="text-left sm:text-right shrink-0 space-y-1">
                <span className="inline-flex items-center rounded-md border border-aged-stone bg-parchment px-2.5 py-0.5 text-sm font-medium text-iron-ink">
                  {SESSION_STATUS_LABELS[session.status] ?? session.status}
                </span>
                <p className="text-sm font-mono text-muted-stone tabular-nums">
                  Cập nhật: {formatVnDateTime(session.last_heartbeat_at)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
