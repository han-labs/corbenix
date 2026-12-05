import { FileText, Pencil, Pin, Star, Trash2 } from "lucide-react";
import type { TaskSummary } from "../types/corbenix";

interface TaskActionButtonsProps {
  task: TaskSummary;
  busy: boolean;
  compact?: boolean;
  onComplete: (task: TaskSummary) => void;
  onTogglePin: (task: TaskSummary) => void;
  onToggleImportant: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
  onEdit: (task: TaskSummary) => void;
  onDelete: (task: TaskSummary) => void;
}

export function TaskActionButtons({
  task,
  busy,
  compact = false,
  onTogglePin,
  onToggleImportant,
  onInspectRaw,
  onEdit,
  onDelete,
}: TaskActionButtonsProps) {
  const isPinned = Boolean(task.tier1_pinned_at);
  const btnPadding = compact ? "px-2.5 py-1 text-sm" : "px-3 py-1.5 text-sm";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => onTogglePin(task)}
        aria-label={
          isPinned
            ? `Bỏ ghim "${task.title}" khỏi việc ưu tiên`
            : `Ghim "${task.title}" lên 3 việc ưu tiên`
        }
        className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${btnPadding} ${
          isPinned
            ? "bg-castle-slate border-antique-gold text-sidebar-gold"
            : "bg-ivory border-aged-stone text-iron-ink hover:border-antique-gold"
        }`}
      >
        <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{isPinned ? "Bỏ ghim" : "Ghim"}</span>
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => onToggleImportant(task)}
        aria-label={
          task.is_important
            ? `Bỏ đánh dấu quan trọng cho "${task.title}"`
            : `Đánh dấu "${task.title}" là quan trọng`
        }
        className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${btnPadding} ${
          task.is_important
            ? "bg-gold-tint border-antique-gold text-gold-ink"
            : "bg-ivory border-aged-stone text-iron-ink hover:border-antique-gold"
        }`}
      >
        <Star
          className={`w-3.5 h-3.5 shrink-0 ${task.is_important ? "fill-antique-gold" : ""}`}
          aria-hidden="true"
        />
        <span>Quan trọng</span>
      </button>

      {task.raw_inbox_id && (
        <button
          type="button"
          onClick={() => onInspectRaw(task.raw_inbox_id!)}
          aria-label={`Xem tin nhắn gốc của "${task.title}"`}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-aged-stone bg-parchment/80 hover:bg-parchment font-medium text-iron-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${btnPadding}`}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Xem tin nhắn gốc</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onEdit(task)}
        aria-label={`Sửa việc "${task.title}"`}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-aged-stone bg-ivory hover:border-castle-slate font-medium text-iron-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${btnPadding}`}
      >
        <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Sửa</span>
      </button>

      <button
        type="button"
        onClick={() => onDelete(task)}
        aria-label={`Xóa việc "${task.title}"`}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-aged-stone bg-ivory hover:border-wax-crimson hover:bg-crimson-tint hover:text-wax-crimson font-medium text-muted-stone transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${btnPadding}`}
      >
        <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Xóa</span>
      </button>
    </div>
  );
}
