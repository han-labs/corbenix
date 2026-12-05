import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  FileText,
  Inbox,
  Plus,
  Send,
  ShieldAlert,
  Star,
  X,
} from "lucide-react";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  type DashboardResponse,
  type InboxCaptureResponse,
  type LifeArea,
  type PendingApproval,
  type TaskSummary,
} from "../types/corbenix";
import { formatRelativeDeadline, formatVnDateTime } from "../utils/format";
import { TaskActionButtons } from "./TaskActionButtons";

interface Tier2LedgerZoneProps {
  tier2: DashboardResponse["tier2"];
  pendingApprovals: PendingApproval[];
  busyTaskId: string | null;
  resolvingApprovalId: string | null;
  isCapturing: boolean;
  captureError: string | null;
  captureResult: InboxCaptureResponse | null;
  approvalError: string | null;
  onQuickCapture: (text: string) => Promise<boolean>;
  onResolveApproval: (approvalId: string, decision: "approved" | "rejected") => void;
  onComplete: (task: TaskSummary) => void;
  onTogglePin: (task: TaskSummary) => void;
  onToggleImportant: (task: TaskSummary) => void;
  onEdit: (task: TaskSummary) => void;
  onDelete: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
  onOpenNewTask: () => void;
}

export function Tier2LedgerZone({
  tier2,
  pendingApprovals,
  busyTaskId,
  resolvingApprovalId,
  isCapturing,
  captureError,
  captureResult,
  approvalError,
  onQuickCapture,
  onResolveApproval,
  onComplete,
  onTogglePin,
  onToggleImportant,
  onEdit,
  onDelete,
  onInspectRaw,
  onOpenNewTask,
}: Tier2LedgerZoneProps) {
  const [captureText, setCaptureText] = useState("");
  const [selectedArea, setSelectedArea] = useState<LifeArea | "all">("all");

  const activeApprovals = pendingApprovals.filter(
    (item) => item.status === "pending" || item.status === "resolving"
  );

  const totalTier2Count = LIFE_AREAS.reduce(
    (acc, area) => acc + (tier2[area]?.count ?? 0),
    0
  );

  const visibleAreas = selectedArea === "all" ? LIFE_AREAS : [selectedArea];

  const handleCaptureSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = captureText.trim();
    if (!trimmed) return;
    const ok = await onQuickCapture(trimmed);
    if (ok) {
      setCaptureText("");
    }
  };

  return (
    <section aria-labelledby="zone-tier2-heading" className="space-y-4">
      <div className="bg-ivory border border-aged-stone rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-base font-semibold text-iron-ink">
            Lossless Quick Capture
          </h2>
          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-1 text-xs font-medium text-heraldic-teal hover:text-castle-slate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-1.5 py-0.5"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Manual Entry</span>
          </button>
        </div>

        <form onSubmit={(e) => void handleCaptureSubmit(e)} className="space-y-2.5">
          <label htmlFor="quick-capture-input" className="sr-only">
            Quick capture tasks, links, or notes
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="quick-capture-input"
              type="text"
              value={captureText}
              onChange={(e) => setCaptureText(e.target.value)}
              placeholder="Quăng nhanh việc, link, hạn chót (VD: Nộp báo cáo chiều mai)..."
              className="flex-1 min-w-0 rounded-lg border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink placeholder:text-muted-stone/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
            <button
              type="submit"
              disabled={isCapturing || !captureText.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-castle-slate px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-heraldic-teal disabled:opacity-50 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isCapturing ? "Saving..." : "Capture"}</span>
            </button>
          </div>
        </form>

        {captureError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2 text-xs text-wax-crimson"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="break-words">{captureError}</span>
          </div>
        )}

        {captureResult && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-verdigris/35 bg-verdigris-tint px-3 py-2 text-xs text-verdigris"
          >
            <span className="break-words">{captureResult.summary_message}</span>
            <button
              type="button"
              onClick={() => onInspectRaw(captureResult.raw_id)}
              className="inline-flex items-center gap-1 font-semibold underline cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Inspect Raw</span>
            </button>
          </div>
        )}
      </div>

      <div
        className={`bg-ivory rounded-xl p-4 sm:p-5 shadow-sm space-y-3 border ${
          activeApprovals.length > 0 ? "border-burnished-gold/60" : "border-aged-stone"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert
              className={`w-4 h-4 ${
                activeApprovals.length > 0 ? "text-burnished-gold" : "text-muted-stone"
              }`}
              aria-hidden="true"
            />
            <h2 className="font-serif text-base font-semibold text-iron-ink">
              HITL Pending Approvals
            </h2>
          </div>
          <span className="rounded-full bg-parchment border border-aged-stone px-2 py-0.5 font-mono text-xs text-iron-ink tabular-nums">
            {activeApprovals.length}
          </span>
        </div>

        {approvalError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2 text-xs text-wax-crimson"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="break-words">{approvalError}</span>
          </div>
        )}

        {activeApprovals.length === 0 ? (
          <p className="text-xs text-muted-stone">
            No AI or Telegram destructive/overwriting mutations awaiting your approval.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {activeApprovals.map((approval) => {
              const isResolving =
                approval.status === "resolving" || resolvingApprovalId === approval.id;
              return (
                <li
                  key={approval.id}
                  className="rounded-lg border border-burnished-gold/40 bg-gold-tint/70 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-ivory border border-burnished-gold/40 px-2 py-0.5 font-mono text-[11px] font-medium text-burnished-gold">
                      {approval.action_type}
                    </span>
                    <span className="font-mono text-[11px] text-muted-stone tabular-nums">
                      Expires {formatVnDateTime(approval.expires_at)}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-iron-ink break-words">
                    {approval.summary_text}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => onResolveApproval(approval.id, "approved")}
                      className="inline-flex items-center gap-1 rounded-md bg-verdigris px-2.5 py-1 text-xs font-medium text-white transition-colors duration-150 hover:bg-heraldic-teal disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isResolving ? "Resolving..." : "Approve"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => onResolveApproval(approval.id, "rejected")}
                      className="inline-flex items-center gap-1 rounded-md border border-wax-crimson/40 bg-ivory px-2.5 py-1 text-xs font-medium text-wax-crimson transition-colors duration-150 hover:bg-crimson-tint disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="bg-ivory border border-aged-stone rounded-xl p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2
              id="zone-tier2-heading"
              className="font-serif text-lg font-semibold text-iron-ink"
            >
              Tier 2 — 100% Ledger
            </h2>
            <p className="text-xs text-muted-stone">
              Every remaining open task grouped honestly by life area
            </p>
          </div>
          <span className="rounded-full bg-parchment border border-aged-stone px-2.5 py-0.5 font-mono text-xs text-iron-ink tabular-nums">
            {totalTier2Count}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter Tier 2 by life area">
          <button
            type="button"
            onClick={() => setSelectedArea("all")}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
              selectedArea === "all"
                ? "bg-castle-slate border-castle-slate text-white"
                : "bg-parchment/70 border-aged-stone text-iron-ink hover:bg-parchment"
            }`}
          >
            <span>All</span>
            <span className="font-mono tabular-nums">({totalTier2Count})</span>
          </button>
          {LIFE_AREAS.map((area) => {
            const count = tier2[area]?.count ?? 0;
            const active = selectedArea === area;
            return (
              <button
                key={area}
                type="button"
                onClick={() => setSelectedArea(area)}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                  active
                    ? "bg-castle-slate border-castle-slate text-white"
                    : "bg-parchment/70 border-aged-stone text-iron-ink hover:bg-parchment"
                }`}
              >
                <span>{LIFE_AREA_LABELS[area]}</span>
                <span className="font-mono tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {visibleAreas.map((area) => {
            const bucket = tier2[area] ?? { count: 0, items: [] };
            return (
              <div
                key={area}
                className="rounded-lg border border-aged-stone/80 bg-vellum/50 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-castle-slate">
                    {LIFE_AREA_LABELS[area]}
                  </h3>
                  <span className="font-mono text-xs text-muted-stone tabular-nums">
                    {bucket.count}
                  </span>
                </div>

                {bucket.items.length === 0 ? (
                  <p className="text-xs text-muted-stone italic">No items in this area.</p>
                ) : (
                  <ul className="space-y-2">
                    {bucket.items.map((task) => {
                      const deadline = formatRelativeDeadline(task.due_at);
                      return (
                        <li
                          key={task.id}
                          className="rounded-lg border border-aged-stone bg-ivory p-2.5 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-medium text-iron-ink break-words">
                              {task.title}
                            </p>
                            <span
                              className={`font-mono text-[11px] tabular-nums shrink-0 ${
                                deadline.isOverdue
                                  ? "text-wax-crimson font-semibold"
                                  : "text-muted-stone"
                              }`}
                            >
                              {deadline.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1">
                              {task.inbox_unreviewed && (
                                <span className="inline-flex items-center gap-1 rounded bg-verdigris-tint border border-verdigris/30 px-1.5 py-0.5 text-[10px] font-medium text-verdigris">
                                  <Inbox className="w-2.5 h-2.5" aria-hidden="true" />
                                  <span>Mới từ Hộp thư</span>
                                </span>
                              )}
                              {task.is_important && (
                                <span className="inline-flex items-center gap-1 rounded bg-gold-tint border border-burnished-gold/35 px-1.5 py-0.5 text-[10px] font-medium text-burnished-gold">
                                  <Star className="w-2.5 h-2.5" aria-hidden="true" />
                                  <span>Important</span>
                                </span>
                              )}
                            </div>

                            <TaskActionButtons
                              task={task}
                              busy={busyTaskId === task.id}
                              compact
                              onComplete={onComplete}
                              onTogglePin={onTogglePin}
                              onToggleImportant={onToggleImportant}
                              onInspectRaw={onInspectRaw}
                              onEdit={onEdit}
                              onDelete={onDelete}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
