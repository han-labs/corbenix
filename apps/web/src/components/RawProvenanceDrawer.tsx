import { useEffect, useState } from "react";
import { AlertCircle, FileText, Image as ImageIcon, Mic, X } from "lucide-react";
import { fetchAuthenticatedMediaBlobUrl } from "../api/client";
import { useInboxRawQuery } from "../api/hooks";
import { formatSourceChannel, formatVnDateTime } from "../utils/format";

interface RawProvenanceDrawerProps {
  rawId: string | null;
  onClose: () => void;
}

export function RawProvenanceDrawer({ rawId, onClose }: RawProvenanceDrawerProps) {
  const { data, isLoading, isError, error } = useInboxRawQuery(rawId);
  const [mediaObjectUrl, setMediaObjectUrl] = useState<string | null>(null);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => {
    if (!rawId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rawId, onClose]);

  useEffect(() => {
    if (!rawId || !data?.has_media || data.media_kind !== "image") {
      setMediaObjectUrl(null);
      setMediaError(null);
      setMediaLoading(false);
      return;
    }

    const controller = new AbortController();
    let createdUrl: string | null = null;
    setMediaLoading(true);
    setMediaError(null);

    fetchAuthenticatedMediaBlobUrl(rawId, controller.signal)
      .then((url) => {
        if (controller.signal.aborted) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setMediaObjectUrl(url);
        setMediaLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : "Failed to load protected image.";
        setMediaError(msg);
        setMediaLoading(false);
      });

    return () => {
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [rawId, data?.has_media, data?.media_kind]);

  if (!rawId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-iron-ink/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raw-drawer-heading"
    >
      <div className="bg-ivory border-l border-aged-stone w-full max-w-lg h-full flex flex-col shadow-xl">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-aged-stone bg-parchment/70">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-castle-slate" aria-hidden="true" />
            <h2 id="raw-drawer-heading" className="font-serif text-lg font-semibold text-iron-ink">
              Immutable Raw Source
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close raw source drawer"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {isLoading && (
            <div className="space-y-3 animate-pulse">
              <div className="h-5 bg-parchment rounded w-1/2" />
              <div className="h-24 bg-parchment rounded w-full" />
            </div>
          )}

          {isError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2.5 text-xs text-wax-crimson"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {error instanceof Error ? error.message : "Could not load raw source record."}
              </span>
            </div>
          )}

          {data && (
            <>
              <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-parchment/60 border border-aged-stone p-3 text-xs">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted-stone">Channel</p>
                  <p className="font-medium text-iron-ink">
                    {formatSourceChannel(data.source_channel)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted-stone">Captured</p>
                  <p className="font-mono text-iron-ink tabular-nums">
                    {formatVnDateTime(data.created_at)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted-stone">Status</p>
                  <p className="font-mono text-iron-ink">{data.processing_status}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted-stone">Record ID</p>
                  <p className="font-mono text-muted-stone truncate">{data.id}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-stone">
                  Original Text (Verbatim)
                </h3>
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-aged-stone bg-vellum/60 p-3 text-xs font-sans text-iron-ink leading-relaxed">
                  {data.raw_text || "(No text payload)"}
                </pre>
              </div>

              {data.transcript_text && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-heraldic-teal" aria-hidden="true" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-heraldic-teal">
                      Voice Transcript (Preserved Forever)
                    </h3>
                  </div>
                  <pre className="whitespace-pre-wrap break-words rounded-lg border border-aged-stone bg-parchment/60 p-3 text-xs font-sans text-iron-ink leading-relaxed">
                    {data.transcript_text}
                  </pre>
                  {data.media_purged_at && (
                    <p className="text-[11px] text-muted-stone">
                      Raw audio file purged after 7-day retention on{" "}
                      <span className="font-mono">{formatVnDateTime(data.media_purged_at)}</span>.
                    </p>
                  )}
                </div>
              )}

              {data.has_media && data.media_kind === "image" && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-castle-slate" aria-hidden="true" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-castle-slate">
                      Authenticated Attachment
                    </h3>
                  </div>

                  {mediaLoading && (
                    <div className="h-44 rounded-lg bg-parchment animate-pulse border border-aged-stone" />
                  )}

                  {mediaError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2 text-xs text-wax-crimson"
                    >
                      {mediaError}
                    </div>
                  )}

                  {mediaObjectUrl && (
                    <img
                      src={mediaObjectUrl}
                      alt={`Original captured attachment for ${data.id}`}
                      className="w-full rounded-lg border border-aged-stone bg-vellum object-contain max-h-96"
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
