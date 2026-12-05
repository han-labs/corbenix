import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, X } from "lucide-react";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  type ContextItemCreateInput,
  type LifeArea,
} from "../types/corbenix";

interface ContextItemModalProps {
  isOpen: boolean;
  defaultArea?: LifeArea;
  isSaving: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onCreate: (payload: ContextItemCreateInput) => Promise<void>;
}

export function ContextItemModal({
  isOpen,
  defaultArea = "work",
  isSaving,
  errorMessage,
  onClose,
  onCreate,
}: ContextItemModalProps) {
  const [title, setTitle] = useState("");
  const [lifeArea, setLifeArea] = useState<LifeArea>(defaultArea);
  const [sourceUrl, setSourceUrl] = useState("");
  const [content, setContent] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle("");
    setLifeArea(defaultArea);
    setSourceUrl("");
    setContent("");
    setValidationError(null);
  }, [isOpen, defaultArea]);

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
      setValidationError("Vui lòng nhập tiêu đề tài liệu.");
      return;
    }

    const trimmedUrl = sourceUrl.trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setValidationError("Liên kết tham khảo cần bắt đầu bằng http:// hoặc https://.");
      return;
    }

    setValidationError(null);
    await onCreate({
      title: trimmedTitle,
      life_area: lifeArea,
      source_url: trimmedUrl || null,
      content: content.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="context-modal-title"
    >
      <div className="ivory-card w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/70">
          <h2 id="context-modal-title" className="font-serif text-xl font-semibold text-iron-ink">
            Thêm tài liệu ngữ cảnh
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại tài liệu ngữ cảnh"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4" noValidate>
          <p className="text-sm text-muted-stone">
            Lưu ghi chú, tài liệu tham khảo hoặc liên kết theo mảng để trợ lý đối chiếu khi gợi ý việc.
          </p>

          <div>
            <label
              htmlFor="context-title-input"
              className="block text-sm font-medium text-iron-ink mb-1.5"
            >
              Tiêu đề <span className="text-wax-crimson">*</span>
            </label>
            <input
              id="context-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Quy chuẩn thiết kế API quý 4"
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3.5 py-2.5 text-base text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="context-area-select"
                className="block text-sm font-medium text-iron-ink mb-1.5"
              >
                Mảng cuộc sống
              </label>
              <select
                id="context-area-select"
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
              <label
                htmlFor="context-url-input"
                className="block text-sm font-medium text-iron-ink mb-1.5"
              >
                Liên kết tham khảo
              </label>
              <input
                id="context-url-input"
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-aged-stone bg-ivory px-3.5 py-2.5 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="context-content-input"
              className="block text-sm font-medium text-iron-ink mb-1.5"
            >
              Nội dung ghi chú
            </label>
            <textarea
              id="context-content-input"
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Tóm tắt các ý chính hoặc dữ liệu cần nhớ..."
              className="w-full rounded-lg border border-aged-stone bg-ivory px-3.5 py-2.5 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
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
              {isSaving ? "Đang lưu..." : "Lưu tài liệu"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
