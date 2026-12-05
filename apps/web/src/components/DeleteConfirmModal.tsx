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
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-heading"
    >
      <div className="ivory-card w-full max-w-md shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-crimson-tint/70">
          <div className="flex items-center gap-2 text-wax-crimson">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            <h2 id="delete-modal-heading" className="font-serif text-lg font-semibold">
              Xác nhận xóa công việc
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Đóng xác nhận xóa"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-iron-ink leading-relaxed">
            Bạn có chắc muốn xóa vĩnh viễn công việc{" "}
            <span className="font-semibold break-words">&ldquo;{task.title}&rdquo;</span>?
            Nếu đầu việc này được tạo từ tin nhắn gốc, bản tin nhắn gốc vẫn được lưu trữ nguyên vẹn.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3.5 py-2.5 text-sm text-wax-crimson"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-aged-stone bg-ivory px-4 py-2 text-sm font-medium text-iron-ink hover:bg-parchment cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => void onConfirm(task.id)}
              className="rounded-lg bg-wax-crimson px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wax-crimson"
            >
              {isDeleting ? "Đang xóa..." : "Xóa việc"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
