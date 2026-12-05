import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { TaskSummary } from "../types/corbenix";

interface DeleteConfirmModalProps {
  task: TaskSummary | null;
  isDeleting: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: (taskId: string) => Promise<void>;
}

export function DeleteConfirmModal({
  task,
  isDeleting,
  errorMessage,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [task, onCancel]);

  if (!task) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/45 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-heading"
    >
      <div className="bg-ivory border border-aged-stone rounded-xl w-full max-w-md shadow-lg overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-aged-stone bg-crimson-tint/60">
          <div className="flex items-center gap-2 text-wax-crimson">
            <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            <h2 id="delete-modal-heading" className="font-serif text-base font-semibold">
              Confirm Delete Task
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close delete confirmation"
            className="p-1 rounded text-muted-stone hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-iron-ink leading-relaxed">
            Permanently remove <span className="font-semibold break-words">&ldquo;{task.title}&rdquo;</span>{" "}
            from your ledger? Linked raw inbox provenance remains preserved in{" "}
            <code className="font-mono text-xs">inbox_raw</code>.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2 text-xs text-wax-crimson"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-aged-stone bg-ivory px-3.5 py-2 text-xs font-medium text-iron-ink hover:bg-parchment cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => void onConfirm(task.id)}
              className="rounded-lg bg-wax-crimson px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:opacity-90 disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wax-crimson"
            >
              {isDeleting ? "Deleting..." : "Delete Task"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
