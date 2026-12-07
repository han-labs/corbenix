import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";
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
  const { locale, t } = useLocale();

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
      <div className="codex-card w-full max-w-md shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-crimson-tint/75">
          <div className="flex items-center gap-2 text-crimson-ink">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            <h2 id="delete-modal-heading" className="font-serif text-[18px] font-semibold">
              {t("Xác nhận xóa công việc", "Confirm delete task")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t("Đóng xác nhận xóa", "Close delete confirmation")}
            className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-iron-ink leading-relaxed">
            {locale === "en" ? (
              <>
                Move task <span className="font-semibold break-words">&ldquo;{task.title}&rdquo;</span>{" "}
                to Trash? You can restore it within 7 days, and Liod&apos;s memories will be preserved.
              </>
            ) : (
              <>
                Bạn có chắc muốn chuyển công việc{" "}
                <span className="font-semibold break-words">&ldquo;{task.title}&rdquo;</span> vào
                Thùng rác? Bạn có thể khôi phục trong 7 ngày và thao tác này không làm mất trí nhớ của
                Liod.
              </>
            )}
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-aged-stone bg-ivory px-4 py-2 text-sm font-medium text-iron-ink hover:bg-parchment cursor-pointer"
            >
              {t("Hủy", "Cancel")}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => void onConfirm(task.id)}
              className="rounded-xl bg-wax-crimson px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              {isDeleting ? t("Đang xóa...", "Deleting...") : t("Xóa việc", "Delete task")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
