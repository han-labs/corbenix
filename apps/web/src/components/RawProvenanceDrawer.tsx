import { useEffect, useState } from "react";
import { AlertCircle, FileText, Image as ImageIcon, Mic, X } from "lucide-react";
import { fetchAuthenticatedMediaBlobUrl } from "../api/client";
import { useInboxRawQuery } from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import type { InboxRawRecord } from "../types/corbenix";
import { formatSourceChannel, formatVnDateTime } from "../utils/format";

interface RawProvenanceDrawerProps {
  rawId: string | null;
  onClose: () => void;
}

const PROCESSING_STATUS_LABELS: Record<
  InboxRawRecord["processing_status"],
  { vi: string; en: string }
> = {
  pending: { vi: "Đang xử lý", en: "Processing" },
  processed: { vi: "Đã phân tích xong", en: "Processed" },
  fallback_raw: { vi: "Đã lưu bản gốc", en: "Saved as raw" },
  failed: { vi: "Gặp lỗi xử lý", en: "Processing failed" },
};

export function RawProvenanceDrawer({ rawId, onClose }: RawProvenanceDrawerProps) {
  const { locale, t } = useLocale();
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
        const msg = err instanceof Error ? err.message : "__MEDIA_LOAD_ERROR__";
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
      <div className="bg-ivory border-l-[1.5px] border-aged-stone w-full max-w-lg h-full flex flex-col shadow-xl">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/60">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-forest-ink" aria-hidden="true" />
            <h2 id="raw-drawer-heading" className="font-serif text-[20px] font-semibold text-iron-ink">
              {t("Xem tin nhắn gốc", "Original Message")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Đóng khung tin nhắn gốc", "Close original message drawer")}
            className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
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
              className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {error instanceof Error
                  ? error.message
                  : t("Không tải được tin nhắn gốc.", "Could not load original message.")}
              </span>
            </div>
          )}

          {data && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-vellum/70 border border-aged-stone p-4 text-sm">
                <div>
                  <p className="text-[13px] text-muted-stone">{t("Kênh tiếp nhận", "Channel")}</p>
                  <p className="font-medium text-iron-ink">
                    {formatSourceChannel(data.source_channel, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] text-muted-stone">{t("Thời gian nhận", "Received at")}</p>
                  <p className="text-iron-ink tabular-nums">
                    {formatVnDateTime(data.created_at, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] text-muted-stone">{t("Trạng thái xử lý", "Processing status")}</p>
                  <p className="font-medium text-iron-ink">
                    {PROCESSING_STATUS_LABELS[data.processing_status]?.[locale] ??
                      data.processing_status}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] text-muted-stone">{t("Mã bản ghi", "Record ID")}</p>
                  <p className="text-muted-stone tabular-nums truncate">{data.id}</p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-iron-ink">
                  {t("Nội dung gốc nguyên bản", "Verbatim Raw Content")}
                </h3>
                <pre className="whitespace-pre-wrap break-words rounded-xl border border-aged-stone bg-white/80 p-4 text-sm font-sans text-iron-ink leading-relaxed">
                  {data.raw_text || t("(Không có nội dung văn bản)", "(No text content)")}
                </pre>
              </div>

              {data.transcript_text && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Mic className="w-4 h-4 text-slate-ink" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-ink">
                      {t("Bản chép lời thoại (lưu lâu dài)", "Voice Transcript (retained)")}
                    </h3>
                  </div>
                  <pre className="whitespace-pre-wrap break-words rounded-xl border border-aged-stone bg-vellum/60 p-4 text-sm font-sans text-iron-ink leading-relaxed">
                    {data.transcript_text}
                  </pre>
                  {data.media_purged_at && (
                    <p className="text-[13px] text-muted-stone tabular-nums">
                      {t(
                        `Tệp âm thanh gốc đã tự động dọn sau 7 ngày vào ${formatVnDateTime(data.media_purged_at, "vi")}.`,
                        `Original audio file was automatically purged after 7 days on ${formatVnDateTime(data.media_purged_at, "en")}.`
                      )}
                    </p>
                  )}
                </div>
              )}

              {data.has_media && data.media_kind === "image" && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-forest-ink" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-forest-ink">
                      {t("Ảnh chụp đính kèm", "Attached Image")}
                    </h3>
                  </div>

                  {mediaLoading && (
                    <div className="h-44 rounded-xl bg-parchment animate-pulse border border-aged-stone" />
                  )}

                  {mediaError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
                    >
                      {mediaError === "__MEDIA_LOAD_ERROR__"
                        ? t("Không tải được ảnh đính kèm.", "Could not load attached image.")
                        : mediaError}
                    </div>
                  )}

                  {mediaObjectUrl && (
                    <img
                      src={mediaObjectUrl}
                      alt={t(
                        `Ảnh đính kèm của bản ghi ${data.id}`,
                        `Attached image for record ${data.id}`
                      )}
                      className="w-full rounded-xl border border-aged-stone bg-vellum object-contain max-h-96"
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
