import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, X } from "lucide-react";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  type LifeArea,
  type TaskCreateInput,
  type TaskSummary,
  type TaskUpdateInput,
} from "../types/corbenix";
import { fromDatetimeLocalValue, toDatetimeLocalValue } from "../utils/format";

interface TaskModalProps {
  isOpen: boolean;
  editingTask: TaskSummary | null;
  defaultArea?: LifeArea;
  isSaving: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onCreate: (payload: TaskCreateInput) => Promise<void>;
  onUpdate: (taskId: string, payload: TaskUpdateInput) => Promise<void>;
}

export function TaskModal({
  isOpen,
  editingTask,
  defaultArea = "work",
  isSaving,
  errorMessage,
  onClose,
  onCreate,
  onUpdate,
}: TaskModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [lifeArea, setLifeArea] = useState<LifeArea>(defaultArea);
  const [dueLocal, setDueLocal] = useState("");
  const [firstStep, setFirstStep] = useState("");
  const [isImportant, setIsImportant] = useState(false);
  const [tier1Pinned, setTier1Pinned] = useState(false);
  const [markReviewed, setMarkReviewed] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description ?? "");
      setLifeArea(editingTask.life_area);
      setDueLocal(toDatetimeLocalValue(editingTask.due_at));
      setFirstStep(editingTask.first_step ?? "");
      setIsImportant(editingTask.is_important);
      setTier1Pinned(Boolean(editingTask.tier1_pinned_at));
      setMarkReviewed(!editingTask.inbox_unreviewed);
    } else {
      setTitle("");
      setDescription("");
      setLifeArea(defaultArea);
      setDueLocal("");
      setFirstStep("");
      setIsImportant(false);
      setTier1Pinned(false);
      setMarkReviewed(true);
    }
    setValidationError(null);
  }, [isOpen, editingTask, defaultArea]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const combinedError = validationError ?? errorMessage;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError("Vui lòng nhập tên công việc.");
      return;
    }
    setValidationError(null);

    const dueIso = fromDatetimeLocalValue(dueLocal);
    if (editingTask) {
      await onUpdate(editingTask.id, {
        title: trimmedTitle,
        description: description.trim() || null,
        life_area: lifeArea,
        due_at: dueIso,
        first_step: firstStep.trim() || null,
        is_important: isImportant,
        tier1_pinned: tier1Pinned,
        inbox_unreviewed: editingTask.inbox_unreviewed ? !markReviewed : false,
      });
    } else {
      await onCreate({
        title: trimmedTitle,
        description: description.trim() || null,
        life_area: lifeArea,
        due_at: dueIso,
        first_step: firstStep.trim() || null,
        is_important: isImportant,
        tier1_pinned: tier1Pinned,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="ivory-card w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/70">
          <h2 id="task-modal-title" className="font-serif text-xl font-semibold text-iron-ink">
            {editingTask ? "Chỉnh sửa công việc" : "Thêm công việc mới"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại công việc"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4" noValidate>
          <div>
            <label htmlFor="task-title-input" className="block text-sm font-medium text-iron-ink mb-1.5">
              Tên công việc <span className="text-wax-crimson">*</span>
            </label>
            <input
              id="task-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Rà soát đề cương trước thứ Sáu"
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3.5 py-2.5 text-base text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="task-area-select" className="block text-sm font-medium text-iron-ink mb-1.5">
                Mảng cuộc sống
              </label>
              <select
                id="task-area-select"
                value={lifeArea}
                onChange={(e) => setLifeArea(e.target.value as LifeArea)}
                className="w-full rounded-lg border border-aged-stone bg-ivory px-3 py-2.5 text-sm text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              >
                {LIFE_AREAS.map((area) => (
                  <option key={area} value={area}>
                    {LIFE_AREA_LABELS[area]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-due-input" className="block text-sm font-medium text-iron-ink mb-1.5">
                Hạn hoàn thành
              </label>
              <input
                id="task-due-input"
                type="datetime-local"
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
                className="w-full rounded-lg border border-aged-stone bg-ivory px-3 py-2 text-sm font-mono text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="task-first-step-input"
              className="block text-sm font-medium text-iron-ink mb-1.5"
            >
              Gợi ý bước đầu (2–5 phút)
            </label>
            <input
              id="task-first-step-input"
              type="text"
              value={firstStep}
              onChange={(e) => setFirstStep(e.target.value)}
              placeholder="Bước khởi động nhỏ nhất để dễ bắt đầu ngay"
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3.5 py-2.5 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div>
            <label
              htmlFor="task-description-input"
              className="block text-sm font-medium text-iron-ink mb-1.5"
            >
              Ghi chú chi tiết
            </label>
            <textarea
              id="task-description-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Thông tin thêm hoặc lưu ý quan trọng (không bắt buộc)"
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3.5 py-2.5 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-iron-ink cursor-pointer">
              <input
                type="checkbox"
                checked={isImportant}
                onChange={(e) => setIsImportant(e.target.checked)}
                className="rounded border-aged-stone text-castle-slate focus:ring-castle-slate cursor-pointer"
              />
              <span>Đánh dấu quan trọng</span>
            </label>

            <label className="inline-flex items-center gap-2 text-sm font-medium text-iron-ink cursor-pointer">
              <input
                type="checkbox"
                checked={tier1Pinned}
                onChange={(e) => setTier1Pinned(e.target.checked)}
                className="rounded border-aged-stone text-castle-slate focus:ring-castle-slate cursor-pointer"
              />
              <span>Ghim lên 3 việc ưu tiên hôm nay</span>
            </label>

            {editingTask?.inbox_unreviewed && (
              <label className="inline-flex items-center gap-2 text-sm font-medium text-verdigris cursor-pointer">
                <input
                  type="checkbox"
                  checked={markReviewed}
                  onChange={(e) => setMarkReviewed(e.target.checked)}
                  className="rounded border-aged-stone text-verdigris focus:ring-verdigris cursor-pointer"
                />
                <span>Đã xem qua tin từ hộp thư</span>
              </label>
            )}
          </div>

          {combinedError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3.5 py-2.5 text-sm text-wax-crimson"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{combinedError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-aged-stone">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-aged-stone bg-ivory px-4 py-2 text-sm font-medium text-iron-ink hover:bg-parchment cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-castle-slate hover:bg-castle-deep border border-antique-gold/50 px-5 py-2 text-sm font-medium text-sidebar-ink transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              {isSaving ? "Đang lưu..." : editingTask ? "Lưu thay đổi" : "Tạo công việc"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
