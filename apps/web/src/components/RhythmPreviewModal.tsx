import { useEffect, useState } from "react";
import { AlertCircle, Moon, Sun, X } from "lucide-react";
import { useRhythmPreviewQuery } from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import { formatVnDateTime } from "../utils/format";

interface RhythmPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RhythmPreviewModal({ isOpen, onClose }: RhythmPreviewModalProps) {
  const { locale, t } = useLocale();
  const [kind, setKind] = useState<"morning" | "evening">("morning");
  const { data, isLoading, isError, error } = useRhythmPreviewQuery(kind, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/50 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rhythm-modal-heading"
    >
      <div className="codex-card w-full max-w-lg shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/60">
          <h2 id="rhythm-modal-heading" className="font-serif text-[20px] font-semibold text-iron-ink">
            {t("Tóm tắt ngày", "Daily Brief")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Đóng tóm tắt ngày", "Close daily brief")}
            className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setKind("morning")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss tabular-nums ${
                kind === "morning"
                  ? "bg-forest-moss border-forest-moss text-sidebar-ink"
                  : "bg-vellum/75 border-aged-stone text-iron-ink"
              }`}
            >
              <Sun className="w-4 h-4" aria-hidden="true" />
              <span>{t("Buổi sáng (08:00)", "Morning (08:00)")}</span>
            </button>
            <button
              type="button"
              onClick={() => setKind("evening")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss tabular-nums ${
                kind === "evening"
                  ? "bg-forest-moss border-forest-moss text-sidebar-ink"
                  : "bg-vellum/75 border-aged-stone text-iron-ink"
              }`}
            >
              <Moon className="w-4 h-4" aria-hidden="true" />
              <span>{t("Buổi tối (21:30)", "Evening (21:30)")}</span>
            </button>
          </div>

          {isLoading && (
            <div className="h-32 rounded-xl bg-parchment/60 animate-pulse border border-aged-stone" />
          )}

          {isError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {error instanceof Error
                  ? error.message
                  : t("Không tải được bản tóm tắt ngày.", "Could not load daily brief.")}
              </span>
            </div>
          )}

          {data && (
            <div className="space-y-2">
              <p className="text-[13px] text-muted-stone tabular-nums">
                {t("Tổng hợp lúc:", "Generated at:")} {formatVnDateTime(data.generated_at, locale)}
              </p>
              <pre className="whitespace-pre-wrap break-words rounded-xl border border-aged-stone bg-white/80 p-4 text-sm text-iron-ink leading-relaxed font-sans max-h-80 overflow-y-auto">
                {data.message_text}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
