import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertCircle,
  BookOpen,
  BookPlus,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  useAskContextDocumentsMutation,
  useCreateContextItemMutation,
  useTaskDetailQuery,
  useUploadContextDocumentMutation,
} from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  LIFE_AREA_LABELS_EN,
  type ContextAskResponse,
  type LifeArea,
  type TaskSummary,
  type TaskUpdateInput,
} from "../types/corbenix";
import {
  fromDatetimeLocalValue,
  isSafeHttpUrl,
  toDatetimeLocalValue,
} from "../utils/format";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_UPLOAD_EXTENSIONS = [".pdf", ".md", ".markdown", ".txt"] as const;

const MATCHED_BY_LABELS: Record<string, { label: string; labelEn: string; cls: string }> = {
  fts: {
    label: "Từ khóa",
    labelEn: "Keyword",
    cls: "border-slate-ink/35 bg-slate-tint text-slate-ink",
  },
  vector: {
    label: "Ngữ nghĩa",
    labelEn: "Semantic",
    cls: "border-olive/45 bg-olive-tint text-olive-ink",
  },
};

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
  const { locale, t } = useLocale();
  const detailQuery = useTaskDetailQuery(task?.id ?? null);
  const createContextMutation = useCreateContextItemMutation();
  const uploadDocMutation = useUploadContextDocumentMutation();
  const askRagMutation = useAskContextDocumentsMutation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [lifeArea, setLifeArea] = useState<LifeArea>("work");
  const [columnChoice, setColumnChoice] = useState<CardColumnChoice>("todo");
  const [dueLocal, setDueLocal] = useState("");
  const [isImportant, setIsImportant] = useState(false);
  const [markReviewed, setMarkReviewed] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [ctxFormOpen, setCtxFormOpen] = useState(false);
  const [ctxTitle, setCtxTitle] = useState("");
  const [ctxUrl, setCtxUrl] = useState("");
  const [ctxContent, setCtxContent] = useState("");
  const [ctxError, setCtxError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [ragOpen, setRagOpen] = useState(false);
  const [ragQuestion, setRagQuestion] = useState("");
  const [ragError, setRagError] = useState<string | null>(null);
  const [ragResult, setRagResult] = useState<ContextAskResponse | null>(null);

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
    setIsImportant(task.is_important);
    setMarkReviewed(!task.inbox_unreviewed);
    setValidationError(null);
    setCtxFormOpen(false);
    setCtxTitle("");
    setCtxUrl("");
    setCtxContent("");
    setCtxError(null);
    setUploadNotice(null);
    setUploadError(null);
    setRagOpen(false);
    setRagQuestion("");
    setRagError(null);
    setRagResult(null);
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
      setValidationError(t("Vui lòng nhập tiêu đề công việc.", "Please enter a task title."));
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
      is_important: isImportant,
      inbox_unreviewed: task.inbox_unreviewed ? !markReviewed : false,
    });
  };

  const handleAddContext = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = ctxTitle.trim();
    if (!trimmedTitle) {
      setCtxError(t("Vui lòng nhập tiêu đề tài liệu.", "Please enter a document title."));
      return;
    }
    const trimmedUrl = ctxUrl.trim();
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      setCtxError(
        t(
          "Liên kết chỉ hỗ trợ định dạng http:// hoặc https://.",
          "URL must use http:// or https://."
        )
      );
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
      setCtxError(
        err instanceof Error
          ? err.message
          : t("Không thể lưu tài liệu liên quan.", "Could not save reference item.")
      );
    }
  };

  const handleUploadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;

    const lowerName = selected.name.toLowerCase();
    const hasAllowedExt = ALLOWED_UPLOAD_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext)
    );
    if (!hasAllowedExt) {
      setUploadNotice(null);
      setUploadError(
        t(
          "Chỉ hỗ trợ tệp định dạng .pdf, .md hoặc .txt.",
          "Only .pdf, .md, or .txt files are supported."
        )
      );
      return;
    }
    if (selected.size === 0) {
      setUploadNotice(null);
      setUploadError(t("Tệp tải lên đang rỗng (0 bytes).", "Uploaded file is empty (0 bytes)."));
      return;
    }
    if (selected.size > MAX_UPLOAD_BYTES) {
      setUploadNotice(null);
      setUploadError(
        t("Tệp vượt quá giới hạn dung lượng 10 MB.", "File exceeds the 10 MB size limit.")
      );
      return;
    }

    setUploadError(null);
    setUploadNotice(null);
    try {
      const res = await uploadDocMutation.mutateAsync({
        file: selected,
        life_area: lifeArea,
        task_id: task.id,
      });
      setUploadNotice(
        t(
          `Đã tách ${res.chunks_created} đoạn từ ${res.filename} (${res.page_count} trang · ~${res.estimated_tokens} token).`,
          `Indexed ${res.chunks_created} chunks from ${res.filename} (${res.page_count} pages · ~${res.estimated_tokens} tokens).`
        )
      );
      setRagOpen(true);
      await detailQuery.refetch();
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : t("Không thể xử lý tệp tài liệu tải lên.", "Could not process uploaded document.")
      );
    }
  };

  const handleAskRag = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = ragQuestion.trim();
    if (!trimmed) {
      setRagError(
        t("Vui lòng nhập câu hỏi để tra cứu tài liệu.", "Please enter a question to query documents.")
      );
      return;
    }
    setRagError(null);
    try {
      const res = await askRagMutation.mutateAsync({
        question: trimmed,
        task_id: task.id,
        top_k: 5,
        max_context_tokens: 1600,
      });
      setRagResult(res);
    } catch (err) {
      setRagError(
        err instanceof Error
          ? err.message
          : t("Không thể truy vấn tài liệu lúc này.", "Could not query documents right now.")
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-detail-heading"
    >
      <div className="codex-card w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/55">
          <h2 id="card-detail-heading" className="font-serif text-[20px] font-semibold text-iron-ink">
            {t("Chi tiết thẻ công việc", "Task Details")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Đóng chi tiết thẻ", "Close task details")}
            className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="detail-title" className="block text-sm font-medium text-iron-ink mb-1.5">
                {t("Tiêu đề", "Title")} <span className="text-crimson-ink">*</span>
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
                  {t("Mảng", "Area")}
                </label>
                <select
                  id="detail-area"
                  value={lifeArea}
                  onChange={(e) => setLifeArea(e.target.value as LifeArea)}
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                >
                  {LIFE_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {locale === "en" ? LIFE_AREA_LABELS_EN[area] : LIFE_AREA_LABELS[area]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="detail-column" className="block text-sm font-medium text-iron-ink mb-1.5">
                  {t("Cột trên bảng", "Board Column")}
                </label>
                <select
                  id="detail-column"
                  value={columnChoice}
                  onChange={(e) => setColumnChoice(e.target.value as CardColumnChoice)}
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                >
                  <option value="priority">{t("Ưu tiên hôm nay", "Today Focus")}</option>
                  <option value="todo">{t("Cần làm", "To Do")}</option>
                  <option value="in_progress">{t("Đang làm", "In Progress")}</option>
                  <option value="done">{t("Đã xong", "Done")}</option>
                </select>
              </div>

              <div>
                <label htmlFor="detail-due" className="block text-sm font-medium text-iron-ink mb-1.5">
                  {t("Hạn hoàn thành", "Due Date")}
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
              <label htmlFor="detail-desc" className="block text-sm font-medium text-iron-ink mb-1.5">
                {t("Mô tả / Ghi chú", "Description / Notes")}
              </label>
              <textarea
                id="detail-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 pt-3 border-t border-aged-stone">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
                <label className="inline-flex items-center gap-1.5 text-[13px] font-medium text-iron-ink cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={isImportant}
                    onChange={(e) => setIsImportant(e.target.checked)}
                    className="rounded border-aged-stone text-forest-moss focus:ring-forest-moss cursor-pointer"
                  />
                  <span>{t("Đánh dấu quan trọng", "Mark important")}</span>
                </label>

                {task.inbox_unreviewed && (
                  <label className="inline-flex items-center gap-1.5 text-[13px] font-medium text-plum-ink cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={markReviewed}
                      onChange={(e) => setMarkReviewed(e.target.checked)}
                      className="rounded border-aged-stone text-plum-ink focus:ring-plum-ink cursor-pointer"
                    />
                    <span>{t("Đã rà soát tin hộp thư", "Mark inbox reviewed")}</span>
                  </label>
                )}

                {task.raw_inbox_id && (
                  <button
                    type="button"
                    onClick={() => onInspectRaw(task.raw_inbox_id!)}
                    className="inline-flex items-center gap-1 rounded-lg border border-aged-stone bg-vellum px-2.5 py-1 text-[13px] font-medium text-iron-ink hover:bg-parchment cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t("Tin nhắn gốc", "Original message")}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 ml-auto shrink-0">
                <button
                  type="button"
                  onClick={() => onRequestDelete(task)}
                  className="inline-flex items-center gap-1 rounded-lg border border-wax-crimson/45 bg-ivory hover:bg-crimson-tint px-2.5 py-1.5 text-[13px] font-medium text-crimson-ink cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t("Xóa", "Delete")}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-aged-stone bg-ivory hover:bg-parchment px-3 py-1.5 text-[13px] font-medium text-iron-ink cursor-pointer whitespace-nowrap"
                >
                  {t("Đóng", "Close")}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-lg bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-3.5 py-1.5 text-[13px] font-medium text-sidebar-ink cursor-pointer whitespace-nowrap"
                >
                  {isSaving ? t("Đang lưu...", "Saving...") : t("Lưu", "Save")}
                </button>
              </div>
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
          </form>

          {/* Linked Tài liệu liên quan Section + Document Upload + Cited RAG */}
          <section className="pt-4 border-t border-aged-stone space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-forest-ink" aria-hidden="true" />
                <h3 className="font-serif text-[16px] font-semibold text-iron-ink tabular-nums">
                  {t(`Tài liệu liên quan (${contextPack.length})`, `Linked Context (${contextPack.length})`)}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.md,.markdown,.txt"
                  onChange={(e) => void handleUploadFile(e)}
                  aria-label={t("Chọn tệp PDF, Markdown hoặc TXT", "Select PDF, Markdown, or TXT file")}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadDocMutation.isPending}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum px-3 py-1.5 text-[13px] font-medium text-iron-ink hover:bg-parchment cursor-pointer disabled:opacity-60"
                >
                  {uploadDocMutation.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-forest-ink" aria-hidden="true" />
                  )}
                  <span>
                    {uploadDocMutation.isPending
                      ? t("Đang tách đoạn...", "Chunking file...")
                      : t("Tải file (PDF/MD)", "Upload (PDF/MD)")}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCtxFormOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum px-3 py-1.5 text-[13px] font-medium text-iron-ink hover:bg-parchment cursor-pointer"
                >
                  <BookPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{ctxFormOpen ? t("Ẩn biểu mẫu", "Hide form") : t("Gắn tài liệu", "Attach note")}</span>
                </button>

                <button
                  type="button"
                  aria-expanded={ragOpen || contextPack.length > 0}
                  onClick={() => setRagOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-ink/35 bg-slate-tint px-3 py-1.5 text-[13px] font-medium text-slate-ink hover:bg-parchment cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t("Hỏi tài liệu (RAG)", "Ask Documents (RAG)")}</span>
                </button>
              </div>
            </div>

            {uploadNotice && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-xl border border-olive/50 bg-olive-tint px-3.5 py-2 text-[13px] text-olive-ink tabular-nums"
              >
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{uploadNotice}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setUploadNotice(null)}
                  className="font-medium underline cursor-pointer shrink-0"
                >
                  {t("Ẩn", "Dismiss")}
                </button>
              </div>
            )}

            {uploadError && (
              <p role="alert" className="text-[13px] text-crimson-ink">
                {uploadError}
              </p>
            )}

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
                  placeholder={t("Tiêu đề ghi chú / tài liệu...", "Note / document title...")}
                  aria-label={t("Tiêu đề tài liệu liên quan", "Reference document title")}
                  className="w-full rounded-xl border border-aged-stone bg-white px-3 py-1.5 text-sm text-iron-ink"
                />
                <input
                  type="url"
                  value={ctxUrl}
                  onChange={(e) => setCtxUrl(e.target.value)}
                  placeholder={t("Liên kết tham khảo (https://...)", "Reference URL (https://...)")}
                  aria-label={t("Liên kết tài liệu liên quan", "Reference URL")}
                  className="w-full rounded-xl border border-aged-stone bg-white px-3 py-1.5 text-sm text-iron-ink"
                />
                <textarea
                  rows={2}
                  value={ctxContent}
                  onChange={(e) => setCtxContent(e.target.value)}
                  placeholder={t("Nội dung tóm tắt...", "Summary notes...")}
                  aria-label={t("Nội dung tài liệu liên quan", "Reference content")}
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
                    {createContextMutation.isPending
                      ? t("Đang lưu...", "Saving...")
                      : t("Lưu tài liệu", "Save note")}
                  </button>
                </div>
              </form>
            )}

            {detailQuery.isLoading ? (
              <div className="h-16 rounded-xl bg-parchment/50 animate-pulse" />
            ) : contextPack.length === 0 ? (
              <p className="text-[13px] text-muted-stone">
                {t(
                  "Chưa có ghi chú hay đường dẫn tham khảo nào gắn với thẻ này.",
                  "No notes or reference links attached to this task yet."
                )}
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
                            <span>{t("Mở nguồn", "Open link")}</span>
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

            {/* Compact Grounded Document RAG Panel */}
            {(ragOpen || contextPack.length > 0) && (
              <div
                aria-label={t("Hỏi tài liệu RAG", "Ask Documents RAG")}
                className="rounded-xl border border-aged-stone bg-vellum/65 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-iron-ink">
                    <Sparkles className="w-3.5 h-3.5 text-forest-ink" aria-hidden="true" />
                    <span>{t("Hỏi tài liệu (RAG)", "Ask Documents (RAG)")}</span>
                  </span>
                  {ragResult && (
                    <span className="text-[12px] text-muted-stone tabular-nums">
                      {t(
                        `Dùng ${ragResult.token_budget.used_tokens} / ${ragResult.token_budget.budget_tokens} token · ${ragResult.token_budget.chunks_used} đoạn trích`,
                        `Used ${ragResult.token_budget.used_tokens} / ${ragResult.token_budget.budget_tokens} tokens · ${ragResult.token_budget.chunks_used} chunks`
                      )}
                    </span>
                  )}
                </div>

                <form onSubmit={(e) => void handleAskRag(e)} className="flex gap-2" noValidate>
                  <label htmlFor="card-rag-question" className="sr-only">
                    {t("Câu hỏi tra cứu tài liệu", "Document query question")}
                  </label>
                  <input
                    id="card-rag-question"
                    type="text"
                    value={ragQuestion}
                    onChange={(e) => {
                      setRagQuestion(e.target.value);
                      if (ragError) setRagError(null);
                    }}
                    placeholder={t(
                      "Hỏi nội dung trong các tài liệu đính kèm...",
                      "Ask anything about the attached documents..."
                    )}
                    className="flex-1 min-w-0 rounded-xl border border-aged-stone bg-white px-3 py-1.5 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                  />
                  <button
                    type="submit"
                    disabled={askRagMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-3.5 py-1.5 text-sm font-medium text-sidebar-ink cursor-pointer shrink-0"
                  >
                    {askRagMutation.isPending && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>{askRagMutation.isPending ? t("Đang hỏi...", "Asking...") : t("Hỏi AI", "Ask AI")}</span>
                  </button>
                </form>

                {ragError && (
                  <p role="alert" className="text-[13px] text-crimson-ink">
                    {ragError}
                  </p>
                )}

                {ragResult && (
                  <div className="space-y-2.5 pt-1">
                    <div className="rounded-xl border border-aged-stone/80 bg-white/90 p-3 text-sm text-iron-ink leading-relaxed whitespace-pre-line">
                      {ragResult.answer}
                    </div>

                    {ragResult.citations.length > 0 && (
                      <ul className="space-y-1.5">
                        {ragResult.citations.map((cite, idx) => {
                          const safeCiteUrl = isSafeHttpUrl(cite.source_url)
                            ? cite.source_url
                            : null;
                          return (
                            <li
                              key={cite.item_id}
                              className="rounded-lg border border-aged-stone/75 bg-ivory/90 px-3 py-2 text-[12px] space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-iron-ink tabular-nums">
                                  [{idx + 1}] {cite.title}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {cite.matched_by.map((channel) => {
                                    const meta = MATCHED_BY_LABELS[channel];
                                    if (!meta) return null;
                                    return (
                                      <span
                                        key={`${cite.item_id}-${channel}`}
                                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.cls}`}
                                      >
                                        {locale === "en" ? meta.labelEn : meta.label}
                                      </span>
                                    );
                                  })}
                                  {safeCiteUrl && (
                                    <a
                                      href={safeCiteUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 text-slate-ink hover:underline"
                                    >
                                      <span>{t("Nguồn", "Source")}</span>
                                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                    </a>
                                  )}
                                </div>
                              </div>
                              <p className="text-muted-stone leading-snug">{cite.excerpt}</p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
