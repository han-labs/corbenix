import { AlertCircle, Check, ShieldCheck, X } from "lucide-react";
import type { PendingApproval } from "../types/corbenix";
import { formatApprovalActionType, formatVnDateTime } from "../utils/format";

interface ApprovalsViewProps {
  approvals: PendingApproval[];
  resolvingApprovalId: string | null;
  approvalError: string | null;
  onResolveApproval: (approvalId: string, decision: "approved" | "rejected") => void;
}

export function ApprovalsView({
  approvals,
  resolvingApprovalId,
  approvalError,
  onResolveApproval,
}: ApprovalsViewProps) {
  const activeApprovals = approvals.filter(
    (item) => item.status === "pending" || item.status === "resolving"
  );

  return (
    <div className="space-y-6">
      <header className="pb-5 manuscript-divider border-t-0 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[26px] leading-tight font-semibold text-iron-ink">
            Chờ duyệt
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Mọi đề xuất thay đổi, dời hạn hoặc xóa việc từ trợ lý đều dừng tại đây để bạn xác nhận.
          </p>
        </div>

        {activeApprovals.length > 0 && (
          <span className="inline-flex items-center rounded-full border border-antique-gold bg-gold-tint px-3.5 py-1 text-sm font-mono font-semibold text-gold-ink tabular-nums">
            {activeApprovals.length} đề xuất đang chờ
          </span>
        )}
      </header>

      {approvalError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/35 bg-crimson-tint px-4 py-3 text-sm text-wax-crimson"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words">{approvalError}</span>
        </div>
      )}

      {activeApprovals.length === 0 ? (
        <div className="ivory-card p-8 text-center space-y-2.5">
          <ShieldCheck
            className="w-8 h-8 text-verdigris mx-auto"
            aria-hidden="true"
          />
          <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
            Không có đề xuất nào đang chờ
          </h2>
          <p className="text-sm text-muted-stone max-w-md mx-auto">
            Hiện chưa có thao tác nhạy cảm hay đề xuất chỉnh sửa tự động nào cần bạn phê duyệt.
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {activeApprovals.map((approval) => {
            const isResolving =
              approval.status === "resolving" || resolvingApprovalId === approval.id;

            return (
              <li
                key={approval.id}
                className="ivory-card border-antique-gold/70 bg-ivory p-5 space-y-4 shadow-manuscript"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-md border border-antique-gold/60 bg-gold-tint px-3 py-1 text-sm font-medium text-gold-ink">
                    {formatApprovalActionType(approval.action_type)}
                  </span>
                  <span className="font-mono text-sm text-muted-stone tabular-nums">
                    Hết hạn: {formatVnDateTime(approval.expires_at)}
                  </span>
                </div>

                <p className="text-base font-medium text-iron-ink leading-relaxed break-words">
                  {approval.summary_text}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isResolving}
                    onClick={() => onResolveApproval(approval.id, "approved")}
                    className="inline-flex items-center gap-2 rounded-lg bg-verdigris hover:bg-heraldic-teal disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>{isResolving ? "Đang xử lý..." : "Phê duyệt"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isResolving}
                    onClick={() => onResolveApproval(approval.id, "rejected")}
                    className="inline-flex items-center gap-2 rounded-lg border border-wax-crimson/45 bg-ivory hover:bg-crimson-tint disabled:opacity-50 px-4 py-2 text-sm font-medium text-wax-crimson transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    <span>Từ chối</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
