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
  isSaving: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onCreate: (payload: TaskCreateInput) => Promise<void>;
  onUpdate: (taskId: string, payload: TaskUpdateInput) => Promise<void>;
}

export function TaskModal({
  isOpen,
  editingTask,
  isSaving,
  errorMessage,
  onClose,
  onCreate,
  onUpdate,
}: TaskModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [lifeArea, setLifeArea] = useState<LifeArea>("work");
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
      setLifeArea("work");
      setDueLocal("");
      setFirstStep("");
      setIsImportant(false);
      setTier1Pinned(false);
      setMarkReviewed(true);
    }
    setValidationError(null);
  }, [isOpen, editingTask]);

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
      setValidationError("Task title is required.");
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/45 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="bg-ivory border border-aged-stone rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-aged-stone bg-parchment/60">
          <h2 id="task-modal-title" className="font-serif text-lg font-semibold text-iron-ink">
            {editingTask ? "Edit Task" : "New Ledger Task"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task dialog"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4" noValidate>
          <div>
            <label htmlFor="task-title-input" className="block text-xs font-medium text-iron-ink mb-1">
              Title <span className="text-wax-crimson">*</span>
            </label>
            <input
              id="task-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Review architecture RFC before Friday"
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-area-select" className="block text-xs font-medium text-iron-ink mb-1">
                Life Area
              </label>
              <select
                id="task-area-select"
                value={lifeArea}
                onChange={(e) => setLifeArea(e.target.value as LifeArea)}
                className="w-full rounded-lg border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              >
                {LIFE_AREAS.map((area) => (
                  <option key={area} value={area}>
                    {LIFE_AREA_LABELS[area]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-due-input" className="block text-xs font-medium text-iron-ink mb-1">
                Deadline (Local)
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
            <label htmlFor="task-first-step-input" className="block text-xs font-medium text-iron-ink mb-1">
              2–5 Min First Step
            </label>
            <input
              id="task-first-step-input"
              type="text"
              value={firstStep}
              onChange={(e) => setFirstStep(e.target.value)}
              placeholder="Smallest frictionless starting step"
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div>
            <label htmlFor="task-description-input" className="block text-xs font-medium text-iron-ink mb-1">
              Notes / Details
            </label>
            <textarea
              id="task-description-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional context or constraints"
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-iron-ink cursor-pointer">
              <input
                type="checkbox"
                checked={isImportant}
                onChange={(e) => setIsImportant(e.target.checked)}
                className="rounded border-aged-stone text-castle-slate focus:ring-castle-slate cursor-pointer"
              />
              <span>Mark Important</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-iron-ink cursor-pointer">
              <input
                type="checkbox"
                checked={tier1Pinned}
                onChange={(e) => setTier1Pinned(e.target.checked)}
                className="rounded border-aged-stone text-castle-slate focus:ring-castle-slate cursor-pointer"
              />
              <span>Pin to Tier 1 Today&apos;s Desk</span>
            </label>

            {editingTask?.inbox_unreviewed && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-verdigris cursor-pointer">
                <input
                  type="checkbox"
                  checked={markReviewed}
                  onChange={(e) => setMarkReviewed(e.target.checked)}
                  className="rounded border-aged-stone text-verdigris focus:ring-verdigris cursor-pointer"
                />
                <span>Mark inbox capture reviewed</span>
              </label>
            )}
          </div>

          {combinedError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2 text-xs text-wax-crimson"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{combinedError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-aged-stone">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-aged-stone bg-ivory px-3.5 py-2 text-xs font-medium text-iron-ink hover:bg-parchment cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-castle-slate px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-heraldic-teal disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              {isSaving ? "Saving..." : editingTask ? "Save Changes" : "Create Task"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
