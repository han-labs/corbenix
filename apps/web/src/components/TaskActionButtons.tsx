import { Check, FileText, Pencil, Pin, Star, Trash2 } from "lucide-react";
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
  onComplete,
  onTogglePin,
  onToggleImportant,
  onInspectRaw,
  onEdit,
  onDelete,
}: TaskActionButtonsProps) {
  const isPinned = Boolean(task.tier1_pinned_at);
  const iconSize = compact ? "w-3 h-3" : "w-3.5 h-3.5";
  const padClass = compact ? "p-1" : "p-1.5";

  return (
    <div className={`flex flex-wrap items-center ${compact ? "gap-1" : "gap-1.5"}`}>
      <button
        type="button"
        disabled={busy}
        onClick={() => onComplete(task)}
        aria-label={`Mark "${task.title}" done`}
        className={
          compact
            ? `${padClass} rounded border border-aged-stone bg-ivory text-verdigris hover:bg-verdigris-tint disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate`
            : "inline-flex items-center gap-1 rounded-md border border-verdigris/40 bg-verdigris-tint px-2.5 py-1 text-xs font-medium text-verdigris transition-colors duration-150 hover:bg-verdigris hover:text-white disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
        }
      >
        <Check className={iconSize} aria-hidden="true" />
        {!compact && <span>Done</span>}
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => onTogglePin(task)}
        aria-label={
          isPinned ? `Unpin "${task.title}"` : `Pin "${task.title}" to Tier 1`
        }
        className={`${padClass} rounded-md border transition-colors duration-150 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
          isPinned
            ? "bg-castle-slate border-castle-slate text-white"
            : "bg-ivory border-aged-stone text-muted-stone hover:text-iron-ink"
        }`}
      >
        <Pin className={iconSize} aria-hidden="true" />
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => onToggleImportant(task)}
        aria-label={
          task.is_important
            ? `Remove importance on "${task.title}"`
            : `Mark "${task.title}" important`
        }
        className={`${padClass} rounded-md border transition-colors duration-150 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
          task.is_important
            ? "bg-gold-tint border-burnished-gold/50 text-burnished-gold"
            : "bg-ivory border-aged-stone text-muted-stone hover:text-iron-ink"
        }`}
      >
        <Star className={iconSize} aria-hidden="true" />
      </button>

      {task.raw_inbox_id && (
        <button
          type="button"
          onClick={() => onInspectRaw(task.raw_inbox_id!)}
          aria-label={`Inspect raw source for "${task.title}"`}
          className={
            compact
              ? `${padClass} rounded border border-aged-stone bg-parchment text-iron-ink hover:bg-aged-stone/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate`
              : "inline-flex items-center gap-1 rounded-md border border-aged-stone bg-parchment px-2 py-1 text-xs font-medium text-iron-ink transition-colors duration-150 hover:bg-aged-stone/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          }
        >
          <FileText className={iconSize} aria-hidden="true" />
          {!compact && <span>Raw</span>}
        </button>
      )}

      <button
        type="button"
        onClick={() => onEdit(task)}
        aria-label={`Edit "${task.title}"`}
        className={`${padClass} rounded-md border border-aged-stone bg-ivory text-muted-stone transition-colors duration-150 hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate`}
      >
        <Pencil className={iconSize} aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => onDelete(task)}
        aria-label={`Delete "${task.title}"`}
        className={`${padClass} rounded-md border border-aged-stone bg-ivory text-muted-stone transition-colors duration-150 hover:text-wax-crimson hover:border-wax-crimson/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate`}
      >
        <Trash2 className={iconSize} aria-hidden="true" />
      </button>
    </div>
  );
}
