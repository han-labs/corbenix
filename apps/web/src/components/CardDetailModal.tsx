import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  BookOpen,
  BookPlus,
  ExternalLink,
  FileText,
  Trash2,
  X,
} from "lucide-react";
import {
  useCreateContextItemMutation,
  useTaskDetailQuery,
} from "../api/hooks";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  type LifeArea,
  type TaskSummary,
  type TaskUpdateInput,
} from "../types/corbenix";
import {
  fromDatetimeLocalValue,
  isSafeHttpUrl,
  toDatetimeLocalValue,
} from "../utils/format";

type CardColumnChoice = "priority" | "todo" | "in_progress" | "done";

interface CardDetailModalProps {
  task: TaskSummary | null;
  isSaving: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSave: (taskId: string, payload: TaskUpdateInput) => Promise<void>;
  onRequestDelete: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
}

export function CardDetailModal({
  task,
  isSaving,
  errorMessage,
  onClose,
  onSave,
  onRequestDelete,
  onInspectRaw,
}: CardDetailModalProps) {
  const detailQuery = useTaskDetailQuery(task?.id ?? null);
  const createContextMutation = useCreateContextItemMutation();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [lifeArea, setLifeArea] = useState<LifeArea>("work");
  const [columnChoice, setColumnChoice] = useState<CardColumnChoice>("todo");
  const [dueLocal, setDueLocal] = useState("");
  const [firstStep, setFirstStep] = useState("");
  const [isImportant, setIsImportant] = useState(false);
  const [markReviewed, setMarkReviewed] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [ctxFormOpen, setCtxFormOpen] = useState(false);
  const [ctxTitle, setCtxTitle] = useState("");
  const [ctxUrl, setCtxUrl] = useState("");
  const [ctxContent, setCtxContent] = useState("");
  const [ctxError, setCtxError] = useState<string | null>(null);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description ?? "");
    setLifeArea(task.life_area);
    if (task.status === "done") {
      setColumnChoice("done");
    } else if (task.status === "in_progress" && !task.tier1_pinned_at) {
      setColumnChoice("in_progress");
    } else if (task.tier1_pinned_at) {
      setColumnChoice("priority");
    } else {
      setColumnChoice("todo");
    }
    setDueLocal(toDatetimeLocalValue(task.due_at));
    setFirstStep(task.first_step ?? "");
    setIsImportant(task.is_important);
    setMarkReviewed(!task.inbox_unreviewed);
    setValidationError(null);
    setCtxFormOpen(false);
    setCtxTitle("");
    setCtxUrl("");
    setCtxContent("");
    setCtxError(null);
  }, [task]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [task, onClose]);

  if (!task) return null;

  const combinedError = validationError ?? errorMessage;
  const contextPack = detailQuery.data?.context_pack ?? [];

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError("Vui lòng nhập tiêu đề công việc.");
      return;
    }
    setValidationError(null);

    const statusPayload: Pick<TaskUpdateInput, "status" | "tier1_pinned"> =
      columnChoice === "priority"
        ? { status: "open", tier1_pinned: true }
        : columnChoice === "todo"
          ? { status: "open", tier1_pinned: false }
          : columnChoice === "in_progress"
            ? { status: "in_progress", tier1_pinned: false }
            : { status: "done", tier1_pinned: false };

    await onSave(task.id, {
      title: trimmedTitle,
      description: description.trim() || null,
      life_area: lifeArea,
      ...statusPayload,
      due_at: fromDatetimeLocalValue(dueLocal),
      first_step: firstStep.trim() || null,
      is_important: isImportant,
      inbox_unreviewed: task.inbox_unreviewed ? !markReviewed : false,
    });
  };

  const handleAddContext = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = ctxTitle.trim();
    if (!trimmedTitle) {
      setCtxError("Vui lòng nhập tiêu đề tài liệu.");
      return;
    }
    const trimmedUrl = ctxUrl.trim();
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      setCtxError("Liên kết chỉ hỗ trợ định dạng http:// hoặc https://.");
      return;
    }
    setCtxError(null);
    try {
      await createContextMutation.mutateAsync({
        title: trimmedTitle,
        content: ctxContent.trim(),
        source_url: trimmedUrl || null,
        life_area: lifeArea,
        task_id: task.id,
      });
      setCtxTitle("");
      setCtxUrl("");
      setCtxContent("");
      setCtxFormOpen(false);
    } catch (err) {
      setCtxError(err instanceof Error ? err.message : "Không thể lưu tài liệu liên quan.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-detail-heading"
    >
      <div className="codex-card w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/55">
          <h2 id="card-detail-heading" className="font-serif text-[20px] font-semibold text-iron-ink">
            Chi tiết thẻ công việc
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết thẻ"
            className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="detail-title" className="block text-sm font-medium text-iron-ink mb-1.5">
                Tiêu đề <span className="text-crimson-ink">*</span>
              </label>
              <input
                id="detail-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="detail-area" className="block text-sm font-medium text-iron-ink mb-1.5">
                  Mảng
                </label>
                <select
                  id="detail-area"
                  value={lifeArea}
                  onChange={(e) => setLifeArea(e.target.value as LifeArea)}
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                >
                  {LIFE_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {LIFE_AREA_LABELS[area]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="detail-column" className="block text-sm font-medium text-iron-ink mb-1.5">
                  Cột trên bảng
                </label>
                <select
                  id="detail-column"
                  value={columnChoice}
                  onChange={(e) => setColumnChoice(e.target.value as CardColumnChoice)}
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                >
                  <option value="priority">Ưu tiên hôm nay</option>
                  <option value="todo">Cần làm</option>
                  <option value="in_progress">Đang làm</option>
                  <option value="done">Đã xong</option>
                </select>
              </div>

              <div>
                <label htmlFor="detail-due" className="block text-sm font-medium text-iron-ink mb-1.5">
                  Hạn hoàn thành
                </label>
                <input
                  id="detail-due"
                  type="datetime-local"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                />
              </div>
            </div>

            <div>
              <label htmlFor="detail-first-step" className="block text-sm font-medium text-iron-ink mb-1.5">
                Gợi ý bước đầu (2–5 phút)
              </label>
              <input
                id="detail-first-step"
                type="text"
                value={firstStep}
                onChange={(e) => setFirstStep(e.target.value)}
                placeholder="Bước nhỏ dễ bắt đầu ngay (để trống nếu chưa cần)"
                className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
              />
            </div>

            <div>
              <label htmlFor="detail-desc" className="block text-sm font-medium text-iron-ink mb-1.5">
                Mô tả / Ghi chú
              </label>
              <textarea
                id="detail-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-iron-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={isImportant}
                  onChange={(e) => setIsImportant(e.target.checked)}
                  className="rounded border-aged-stone text-forest-moss focus:ring-forest-moss cursor-pointer"
                />
                <span>Đánh dấu quan trọng</span>
              </label>

              {task.inbox_unreviewed && (
                <label className="inline-flex items-center gap-2 text-sm font-medium text-plum-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markReviewed}
                    onChange={(e) => setMarkReviewed(e.target.checked)}
                    className="rounded border-aged-stone text-plum-ink focus:ring-plum-ink cursor-pointer"
                  />
                  <span>Đã rà soát tin hộp thư</span>
                </label>
              )}
            </div>

            {combinedError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{combinedError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-aged-stone">
              <div className="flex flex-wrap items-center gap-2">
                {task.raw_inbox_id && (
                  <button
                    type="button"
                    onClick={() => onInspectRaw(task.raw_inbox_id!)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum px-3 py-2 text-sm font-medium text-iron-ink hover:bg-parchment cursor-pointer"
                  >
                    <FileText className="w-4 h-4" aria-hidden="true" />
                    <span>Xem tin nhắn gốc</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRequestDelete(task)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-wax-crimson/45 bg-ivory hover:bg-crimson-tint px-3 py-2 text-sm font-medium text-crimson-ink cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Xóa</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-aged-stone bg-ivory hover:bg-parchment px-4 py-2 text-sm font-medium text-iron-ink cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-5 py-2 text-sm font-medium text-sidebar-ink cursor-pointer"
                >
                  {isSaving ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </div>
          </form>

          {/* Linked Tài liệu liên quan Section */}
          <section className="pt-4 border-t border-aged-stone space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-forest-ink" aria-hidden="true" />
                <h3 className="font-serif text-[16px] font-semibold text-iron-ink">
                  Tài liệu liên quan ({contextPack.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCtxFormOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum px-3 py-1.5 text-[13px] font-medium text-iron-ink hover:bg-parchment cursor-pointer"
              >
                <BookPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{ctxFormOpen ? "Ẩn biểu mẫu" : "Gắn tài liệu"}</span>
              </button>
            </div>

            {ctxFormOpen && (
              <form
                onSubmit={(e) => void handleAddContext(e)}
                className="rounded-xl border border-aged-stone bg-vellum/60 p-3.5 space-y-2.5"
                noValidate
              >
                <input
                  type="text"
                  value={ctxTitle}
                  onChange={(e) => setCtxTitle(e.target.value)}
                  placeholder="Tiêu đề ghi chú / tài liệu..."
                  aria-label="Tiêu đề tài liệu liên quan"
                  className="w-full rounded-xl border border-aged-stone bg-white px-3 py-1.5 text-sm text-iron-ink"
                />
                <input
                  type="url"
                  value={ctxUrl}
                  onChange={(e) => setCtxUrl(e.target.value)}
                  placeholder="Liên kết tham khảo (https://...)"
                  aria-label="Liên kết tài liệu liên quan"
                  className="w-full rounded-xl border border-aged-stone bg-white px-3 py-1.5 text-sm text-iron-ink"
                />
                <textarea
                  rows={2}
                  value={ctxContent}
                  onChange={(e) => setCtxContent(e.target.value)}
                  placeholder="Nội dung tóm tắt..."
                  aria-label="Nội dung tài liệu liên quan"
                  className="w-full rounded-xl border border-aged-stone bg-white px-3 py-1.5 text-sm text-iron-ink"
                />
                {ctxError && (
                  <p role="alert" className="text-[13px] text-crimson-ink">
                    {ctxError}
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={createContextMutation.isPending}
                    className="rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-3.5 py-1.5 text-sm font-medium text-sidebar-ink cursor-pointer"
                  >
                    {createContextMutation.isPending ? "Đang lưu..." : "Lưu tài liệu"}
                  </button>
                </div>
              </form>
            )}

            {detailQuery.isLoading ? (
              <div className="h-16 rounded-xl bg-parchment/50 animate-pulse" />
            ) : contextPack.length === 0 ? (
              <p className="text-[13px] text-muted-stone">
                Chưa có ghi chú hay đường dẫn tham khảo nào gắn với thẻ này.
              </p>
            ) : (
              <ul className="space-y-2">
                {contextPack.map((ctx) => {
                  const safeUrl = isSafeHttpUrl(ctx.source_url) ? ctx.source_url : null;
                  return (
                    <li
                      key={ctx.id}
                      className="rounded-xl border border-aged-stone bg-white/80 p-3 text-sm space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-iron-ink break-words">
                          {ctx.title}
                        </span>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-ink hover:underline shrink-0"
                          >
                            <span>Mở nguồn</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      {ctx.content && (
                        <p className="text-[13px] text-muted-stone break-words">{ctx.content}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
