import { useEffect, useState } from "react";
import { AlertCircle, Moon, Sun, X } from "lucide-react";
import { useRhythmPreviewQuery } from "../api/hooks";
import { formatVnDateTime } from "../utils/format";

interface RhythmPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RhythmPreviewModal({ isOpen, onClose }: RhythmPreviewModalProps) {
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
      <div className="ivory-card w-full max-w-lg shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/70">
          <h2 id="rhythm-modal-heading" className="font-serif text-xl font-semibold text-iron-ink">
            Tóm tắt ngày
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tóm tắt ngày"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setKind("morning")}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                kind === "morning"
                  ? "bg-castle-slate border-antique-gold text-sidebar-gold"
                  : "bg-parchment/70 border-aged-stone text-iron-ink"
              }`}
            >
              <Sun className="w-4 h-4" aria-hidden="true" />
              <span>Buổi sáng (08:00)</span>
            </button>
            <button
              type="button"
              onClick={() => setKind("evening")}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                kind === "evening"
                  ? "bg-castle-slate border-antique-gold text-sidebar-gold"
                  : "bg-parchment/70 border-aged-stone text-iron-ink"
              }`}
            >
              <Moon className="w-4 h-4" aria-hidden="true" />
              <span>Buổi tối (21:30)</span>
            </button>
          </div>

          {isLoading && (
            <div className="h-32 rounded-lg bg-parchment animate-pulse border border-aged-stone" />
          )}

          {isError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-4 py-3 text-sm text-wax-crimson"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {error instanceof Error ? error.message : "Không tải được bản tóm tắt ngày."}
              </span>
            </div>
          )}

          {data && (
            <div className="space-y-2">
              <p className="text-sm font-mono text-muted-stone tabular-nums">
                Tổng hợp lúc: {formatVnDateTime(data.generated_at)}
              </p>
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-aged-stone bg-vellum/80 p-4 text-sm text-iron-ink leading-relaxed font-sans max-h-80 overflow-y-auto">
                {data.message_text}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
