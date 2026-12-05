import { useEffect, useState } from "react";
import { AlertCircle, FileText, Image as ImageIcon, Mic, X } from "lucide-react";
import { fetchAuthenticatedMediaBlobUrl } from "../api/client";
import { useInboxRawQuery } from "../api/hooks";
import type { InboxRawRecord } from "../types/corbenix";
import { formatSourceChannel, formatVnDateTime } from "../utils/format";

interface RawProvenanceDrawerProps {
  rawId: string | null;
  onClose: () => void;
}

const PROCESSING_STATUS_LABELS: Record<InboxRawRecord["processing_status"], string> = {
  pending: "Đang xử lý",
  processed: "Đã phân tích xong",
  fallback_raw: "Đã lưu bản gốc",
  failed: "Gặp lỗi xử lý",
};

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
        const msg = err instanceof Error ? err.message : "Không tải được ảnh đính kèm.";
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
      className="fixed inset-0 z-50 flex justify-end bg-iron-ink/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raw-drawer-heading"
    >
      <div className="bg-ivory border-l border-aged-stone w-full max-w-lg h-full flex flex-col shadow-xl">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/70">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-castle-slate" aria-hidden="true" />
            <h2 id="raw-drawer-heading" className="font-serif text-xl font-semibold text-iron-ink">
              Xem tin nhắn gốc
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng khung tin nhắn gốc"
            className="p-1.5 rounded-md text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {isLoading && (
            <div className="space-y-3 animate-pulse">
              <div className="h-5 bg-parchment rounded w-1/2" />
              <div className="h-24 bg-parchment rounded w-full" />
            </div>
          )}

          {isError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-4 py-3 text-sm text-wax-crimson"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {error instanceof Error ? error.message : "Không tải được tin nhắn gốc."}
              </span>
            </div>
          )}

          {data && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-parchment/70 border border-aged-stone p-4 text-sm">
                <div>
                  <p className="text-muted-stone">Kênh tiếp nhận</p>
                  <p className="font-medium text-iron-ink">
                    {formatSourceChannel(data.source_channel)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-stone">Thời gian nhận</p>
                  <p className="font-mono text-iron-ink tabular-nums">
                    {formatVnDateTime(data.created_at)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-stone">Trạng thái xử lý</p>
                  <p className="font-medium text-iron-ink">
                    {PROCESSING_STATUS_LABELS[data.processing_status] ?? data.processing_status}
                  </p>
                </div>
                <div>
                  <p className="text-muted-stone">Mã bản ghi</p>
                  <p className="font-mono text-muted-stone truncate">{data.id}</p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-iron-ink">
                  Nội dung gốc nguyên bản
                </h3>
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-aged-stone bg-vellum/70 p-4 text-sm font-sans text-iron-ink leading-relaxed">
                  {data.raw_text || "(Không có nội dung văn bản)"}
                </pre>
              </div>

              {data.transcript_text && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Mic className="w-4 h-4 text-heraldic-teal" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-heraldic-teal">
                      Bản chép lời thoại (lưu lâu dài)
                    </h3>
                  </div>
                  <pre className="whitespace-pre-wrap break-words rounded-lg border border-aged-stone bg-parchment/60 p-4 text-sm font-sans text-iron-ink leading-relaxed">
                    {data.transcript_text}
                  </pre>
                  {data.media_purged_at && (
                    <p className="text-sm text-muted-stone">
                      Tệp âm thanh gốc đã tự động dọn sau 7 ngày lưu giữ vào{" "}
                      <span className="font-mono">{formatVnDateTime(data.media_purged_at)}</span>.
                    </p>
                  )}
                </div>
              )}

              {data.has_media && data.media_kind === "image" && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-castle-slate" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-castle-slate">
                      Ảnh chụp đính kèm
                    </h3>
                  </div>

                  {mediaLoading && (
                    <div className="h-44 rounded-lg bg-parchment animate-pulse border border-aged-stone" />
                  )}

                  {mediaError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3.5 py-2.5 text-sm text-wax-crimson"
                    >
                      {mediaError}
                    </div>
                  )}

                  {mediaObjectUrl && (
                    <img
                      src={mediaObjectUrl}
                      alt={`Ảnh đính kèm của bản ghi ${data.id}`}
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
