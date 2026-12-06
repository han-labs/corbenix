import { useEffect } from "react";
import { Bookmark, BookmarkCheck, ExternalLink, ShieldCheck, X } from "lucide-react";
import type { DigestCategory, DigestItem } from "../types/corbenix";
import { formatVnShortDate, isSafeHttpUrl } from "../utils/format";

const CATEGORY_LABELS: Record<DigestCategory, string> = {
  ai_models: "AI & Mô hình",
  engineering: "Kỹ thuật hệ thống",
  big_tech: "Big Tech",
  tooling: "Công cụ",
};

interface DigestReaderModalProps {
  item: DigestItem | null;
  togglingSave?: boolean;
  onClose: () => void;
  onToggleSave: (itemId: string) => void;
  onMarkRead?: (itemId: string) => void;
}

export function DigestReaderModal({
  item,
  togglingSave = false,
  onClose,
  onToggleSave,
  onMarkRead,
}: DigestReaderModalProps) {
  useEffect(() => {
    if (!item) return;
    if (!item.is_read && onMarkRead) {
      onMarkRead(item.id);
    }
  }, [item, onMarkRead]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const safeUrl = isSafeHttpUrl(item.source_url) ? item.source_url : null;
  const paragraphs = item.reader_content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="digest-reader-title"
    >
      <div className="codex-card w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/55">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="inline-flex rounded-md border border-slate-blue/50 bg-slate-tint px-2 py-0.5 font-medium text-slate-ink">
                {CATEGORY_LABELS[item.category] ?? item.category}
              </span>
              <span className="font-medium text-forest-ink">{item.source_name}</span>
              <span className="text-muted-stone tabular-nums">
                · {formatVnShortDate(item.published_date)}
              </span>
              {item.citation_grounded !== false && (
                <span className="inline-flex items-center gap-1 rounded-full border border-olive/45 bg-olive-tint px-2 py-0.5 text-[12px] font-medium text-olive-ink">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Đã kiểm chứng nguồn</span>
                </span>
              )}
            </div>
            <h2
              id="digest-reader-title"
              className="font-serif text-[20px] leading-snug font-semibold text-iron-ink"
            >
              {item.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng trình đọc bản tin"
            className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          <div className="rounded-xl border border-aged-stone bg-vellum/70 p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-iron-ink">Điểm cốt lõi</h3>
            <p className="text-sm text-iron-ink leading-relaxed">{item.summary}</p>
            {item.key_takeaways.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-sm text-iron-ink">
                {item.key_takeaways.map((point, idx) => (
                  <li key={`${item.id}-pt-${idx}`}>{point}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3 text-sm text-iron-ink leading-relaxed">
            {paragraphs.length > 0 ? (
              paragraphs.map((para, idx) => (
                <p key={`${item.id}-p-${idx}`}>{para}</p>
              ))
            ) : (
              <p className="text-muted-stone">{item.summary}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-aged-stone bg-ivory">
          <button
            type="button"
            disabled={togglingSave}
            onClick={() => onToggleSave(item.id)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
              item.is_saved
                ? "border-ochre bg-ochre-tint text-ochre-ink"
                : "border-aged-stone bg-vellum text-iron-ink hover:bg-parchment"
            }`}
          >
            {item.is_saved ? (
              <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Bookmark className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{item.is_saved ? "Đã lưu" : "Lưu bài viết"}</span>
          </button>

          <div className="flex items-center gap-2.5">
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-white/85 hover:bg-parchment px-4 py-2 text-sm font-medium text-slate-ink"
              >
                <span>Đọc bài gốc</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-forest-moss hover:bg-forest-deep px-4 py-2 text-sm font-medium text-sidebar-ink cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
