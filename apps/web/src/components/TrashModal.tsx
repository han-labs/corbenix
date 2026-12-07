import { useEffect, useState } from "react";
import { AlertCircle, Loader2, RotateCcw, Trash2, X } from "lucide-react";
import {
  usePermanentDeleteTaskMutation,
  useRestoreTaskMutation,
  useTrashedTasksQuery,
} from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import { formatVnDateTime } from "../utils/format";
import { AreaBadge } from "./AreaBadge";

interface TrashModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** 7-day soft-delete Trash dialog keeping deleted tasks recoverable and separate from Liod's memories. */
export function TrashModal({ isOpen, onClose }: TrashModalProps) {
  const { locale, t } = useLocale();
  const trashQuery = useTrashedTasksQuery(isOpen);
  const restoreMutation = useRestoreTaskMutation();
  const permanentDeleteMutation = usePermanentDeleteTaskMutation();
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const items = Array.isArray(trashQuery.data?.items) ? trashQuery.data.items : [];
  const retentionDays = trashQuery.data?.retention_days ?? 7;

  const handleRestore = async (taskId: string) => {
    setActionError(null);
    setBusyTaskId(taskId);
    try {
      await restoreMutation.mutateAsync(taskId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : t("Không thể khôi phục việc.", "Could not restore task.")
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handlePermanentDelete = async (taskId: string) => {
    setActionError(null);
    setBusyTaskId(taskId);
    try {
      await permanentDeleteMutation.mutateAsync(taskId);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : t("Không thể xóa vĩnh viễn việc.", "Could not permanently delete task.")
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trash-modal-heading"
    >
      <div className="codex-card w-full max-w-xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        <header className="flex items-start justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/70 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-iron-ink">
              <Trash2 className="w-5 h-5 text-crimson-ink shrink-0" aria-hidden="true" />
              <h2
                id="trash-modal-heading"
                className="font-serif text-[20px] font-semibold leading-tight"
              >
                {t("Thùng rác", "Trash")}
              </h2>
            </div>
            <p className="text-[13px] text-muted-stone tabular-nums">
              {t(
                `Việc đã xóa tự dọn vĩnh viễn sau ${retentionDays} ngày và không ảnh hưởng trí nhớ của Liod.`,
                `Deleted tasks auto-purge after ${retentionDays} days without affecting Liod's memory.`
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t("Đóng Thùng rác", "Close Trash")}
            className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/35 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {(actionError || trashQuery.isError) && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {actionError ??
                  (trashQuery.error instanceof Error
                    ? trashQuery.error.message
                    : t("Không tải được danh sách Thùng rác.", "Could not load Trash list."))}
              </span>
            </div>
          )}

          {trashQuery.isLoading ? (
            <div className="flex items-center gap-2 py-6 justify-center text-sm text-muted-stone">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>{t("Đang tải Thùng rác...", "Loading Trash...")}</span>
            </div>
          ) : items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/50 p-6 text-center text-sm text-muted-stone">
              {t(
                `Thùng rác đang trống. Các việc bạn xóa sẽ nằm tạm ở đây ${retentionDays} ngày trước khi tự dọn.`,
                `Trash is empty. Deleted tasks remain recoverable here for ${retentionDays} days.`
              )}
            </p>
          ) : (
            <ul className="space-y-2.5">
              {items.map((item) => {
                const isBusy = busyTaskId === item.id;
                return (
                  <li
                    key={item.id}
                    className="rounded-xl border border-aged-stone bg-white/85 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <AreaBadge area={item.life_area} />
                        <span className="font-medium text-sm text-iron-ink break-words">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-[12px] text-muted-stone tabular-nums">
                        {t("Xóa lúc", "Deleted")} {formatVnDateTime(item.deleted_at, locale)} ·{" "}
                        {t("Tự dọn", "Purges")} {formatVnDateTime(item.purge_at, locale)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRestore(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-olive/50 bg-olive-tint hover:bg-forest-moss hover:text-sidebar-ink disabled:opacity-50 px-3 py-1.5 text-[13px] font-medium text-olive-ink transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t("Khôi phục", "Restore")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePermanentDelete(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-wax-crimson/50 bg-ivory hover:bg-crimson-tint disabled:opacity-50 px-3 py-1.5 text-[13px] font-medium text-crimson-ink transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t("Xóa hẳn", "Delete permanently")}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
