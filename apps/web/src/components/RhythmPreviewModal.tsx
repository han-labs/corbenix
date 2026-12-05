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
      className="fixed inset-0 z-50 flex items-center justify-center bg-iron-ink/45 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rhythm-modal-heading"
    >
      <div className="bg-ivory border border-aged-stone rounded-xl w-full max-w-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-aged-stone bg-parchment/70">
          <h2 id="rhythm-modal-heading" className="font-serif text-lg font-semibold text-iron-ink">
            Daily Rhythm Briefing Preview
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close briefing preview"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setKind("morning")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                kind === "morning"
                  ? "bg-castle-slate border-castle-slate text-white"
                  : "bg-parchment/70 border-aged-stone text-iron-ink"
              }`}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Morning (08:00 VN)</span>
            </button>
            <button
              type="button"
              onClick={() => setKind("evening")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                kind === "evening"
                  ? "bg-castle-slate border-castle-slate text-white"
                  : "bg-parchment/70 border-aged-stone text-iron-ink"
              }`}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Evening (21:30 VN)</span>
            </button>
          </div>

          {isLoading && (
            <div className="h-32 rounded-lg bg-parchment animate-pulse border border-aged-stone" />
          )}

          {isError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2 text-xs text-wax-crimson"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {error instanceof Error ? error.message : "Failed to load daily briefing preview."}
              </span>
            </div>
          )}

          {data && (
            <div className="space-y-2">
              <p className="text-[11px] font-mono text-muted-stone">
                Generated at {formatVnDateTime(data.generated_at)}
              </p>
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-aged-stone bg-vellum/70 p-3.5 text-xs text-iron-ink leading-relaxed font-sans max-h-80 overflow-y-auto">
                {data.message_text}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
