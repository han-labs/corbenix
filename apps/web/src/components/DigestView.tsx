import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  RefreshCw,
  Rss,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  useCreateDigestSourceMutation,
  useDeleteDigestSourceMutation,
  useDigestFeedQuery,
  useDigestSourcesQuery,
  useRefreshDigestMutation,
  useToggleDigestSaveMutation,
  useUpdateDigestSourceMutation,
} from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import type {
  DigestItem,
  DigestRefreshResponse,
  DigestSourceType,
} from "../types/corbenix";
import { formatVnDateTime, formatVnShortDate, isSafeHttpUrl } from "../utils/format";

const SOURCE_TYPE_LABELS: Record<DigestSourceType, { vi: string; en: string }> = {
  rss: { vi: "RSS / Atom", en: "RSS / Atom" },
  blog: { vi: "Blog kỹ thuật", en: "Tech Blog" },
  changelog: { vi: "Nhật ký phát hành", en: "Changelog" },
};

export interface DigestViewProps {
  onOpenDigestReader: (item: DigestItem) => void;
}

export function DigestView({ onOpenDigestReader }: DigestViewProps) {
  const { locale, t } = useLocale();
  const [configOpen, setConfigOpen] = useState(false);
  const [newSourceName, setNewSourceName] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [newSourceType, setNewSourceType] = useState<DigestSourceType>("rss");
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [sourceNotice, setSourceNotice] = useState<string | null>(null);
  const [busySourceId, setBusySourceId] = useState<string | null>(null);

  const [refreshSummary, setRefreshSummary] = useState<DigestRefreshResponse | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [savedOnly, setSavedOnly] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const digestQuery = useDigestFeedQuery(
    savedOnly ? { saved_only: true } : { date: selectedDate, saved_only: false },
    true
  );
  const sourcesQuery = useDigestSourcesQuery(configOpen);
  const createSourceMutation = useCreateDigestSourceMutation();
  const updateSourceMutation = useUpdateDigestSourceMutation();
  const deleteSourceMutation = useDeleteDigestSourceMutation();
  const refreshMutation = useRefreshDigestMutation();
  const toggleSaveMutation = useToggleDigestSaveMutation();

  const handleAddSource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = newSourceName.trim();
    const trimmedUrl = newFeedUrl.trim();
    if (!trimmedName) {
      setSourceError(t("Vui lòng nhập tên nguồn tin.", "Please enter a source name."));
      return;
    }
    if (!isSafeHttpUrl(trimmedUrl)) {
      setSourceError(
        t(
          "Đường dẫn RSS/Blog cần bắt đầu bằng http:// hoặc https://.",
          "RSS/Blog URL must start with http:// or https://."
        )
      );
      return;
    }
    setSourceError(null);
    setSourceNotice(null);
    try {
      await createSourceMutation.mutateAsync({
        name: trimmedName,
        feed_url: trimmedUrl,
        source_type: newSourceType,
        enabled: true,
      });
      setNewSourceName("");
      setNewFeedUrl("");
      setNewSourceType("rss");
      setSourceNotice(
        t(
          `Đã thêm nguồn "${trimmedName}" vào danh sách theo dõi.`,
          `Added "${trimmedName}" to your digest sources.`
        )
      );
    } catch (err) {
      setSourceError(
        err instanceof Error ? err.message : t("Không thể thêm nguồn tin mới.", "Could not add feed source.")
      );
    }
  };

  const handleToggleSourceEnabled = async (sourceId: string, nextEnabled: boolean) => {
    setBusySourceId(sourceId);
    setSourceError(null);
    try {
      await updateSourceMutation.mutateAsync({
        sourceId,
        payload: { enabled: nextEnabled },
      });
    } catch (err) {
      setSourceError(
        err instanceof Error
          ? err.message
          : t("Không thể cập nhật trạng thái nguồn.", "Could not update source status.")
      );
    } finally {
      setBusySourceId((curr) => (curr === sourceId ? null : curr));
    }
  };

  const handleDeleteSource = async (sourceId: string, sourceName: string) => {
    setBusySourceId(sourceId);
    setSourceError(null);
    setSourceNotice(null);
    try {
      await deleteSourceMutation.mutateAsync(sourceId);
      setSourceNotice(t(`Đã xóa nguồn "${sourceName}".`, `Removed source "${sourceName}".`));
    } catch (err) {
      setSourceError(
        err instanceof Error ? err.message : t("Không thể xóa nguồn tin này.", "Could not delete source.")
      );
    } finally {
      setBusySourceId((curr) => (curr === sourceId ? null : curr));
    }
  };

  const handleRefreshFeed = async () => {
    setRefreshError(null);
    setRefreshSummary(null);
    try {
      const summary = await refreshMutation.mutateAsync();
      setRefreshSummary(summary);
      setSavedOnly(false);
      setSelectedDate(undefined);
    } catch (err) {
      setRefreshError(
        err instanceof Error
          ? err.message
          : t(
              "Không thể cập nhật bản tin từ các nguồn AI lúc này.",
              "Could not refresh articles from AI digest sources right now."
            )
      );
    }
  };

  const handleToggleSave = async (itemId: string) => {
    setTogglingId(itemId);
    try {
      await toggleSaveMutation.mutateAsync(itemId);
    } finally {
      setTogglingId(null);
    }
  };

  const feed = digestQuery.data;
  const availableDates = feed?.available_dates ?? [];
  const activeDate = savedOnly ? null : selectedDate ?? feed?.selected_date ?? availableDates[0] ?? null;
  const items = feed?.items ?? [];
  const savedCount = feed?.saved_count ?? 0;
  const retentionDays = feed?.retention_days ?? 3;
  const sources = sourcesQuery.data ?? [];

  return (
    <div className="space-y-5">
      {/* Header + Refresh & Sources Controls */}
      <header className="codex-card px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
            {t("Bảng tin", "AI Digest")}
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            {t("Tổng hợp tin công nghệ theo ngày.", "Curated daily engineering & AI news.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[13px] text-muted-stone tabular-nums mr-1">
            {t(
              `Tin chưa lưu tự xóa sau ${retentionDays} ngày`,
              `Unsaved items auto-expire after ${retentionDays} days`
            )}
          </span>

          <button
            type="button"
            disabled={refreshMutation.isPending}
            onClick={() => void handleRefreshFeed()}
            className="inline-flex items-center gap-2 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-3.5 py-2 text-sm font-medium text-sidebar-ink transition cursor-pointer disabled:cursor-not-allowed"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshMutation.isPending ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>
              {refreshMutation.isPending
                ? t("Đang cập nhật...", "Refreshing...")
                : t("Cập nhật tin AI", "Refresh AI News")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setConfigOpen((prev) => !prev)}
            aria-expanded={configOpen}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
              configOpen
                ? "border-slate-ink/50 bg-slate-tint text-slate-ink"
                : "border-aged-stone bg-vellum hover:bg-parchment text-iron-ink"
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>{t("Cấu hình nguồn tin", "Manage Sources")}</span>
            {configOpen ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* On-Demand Refresh Summary Banner */}
      {refreshSummary && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-olive/50 bg-olive-tint px-4 py-2.5 text-sm text-olive-ink"
        >
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {t(
                `Đã kiểm tra ${refreshSummary.sources_checked} nguồn · Đăng ${refreshSummary.published} bài mới · Lọc ${refreshSummary.drama_filtered} tin giật tít${refreshSummary.deduped > 0 ? ` · Bỏ qua ${refreshSummary.deduped} tin trùng` : ""}${refreshSummary.errors.length > 0 ? ` (${refreshSummary.errors.length} nguồn chưa phản hồi)` : ""}`,
                `Checked ${refreshSummary.sources_checked} sources · Published ${refreshSummary.published} new · Filtered ${refreshSummary.drama_filtered} clickbait${refreshSummary.deduped > 0 ? ` · Skipped ${refreshSummary.deduped} duplicates` : ""}${refreshSummary.errors.length > 0 ? ` (${refreshSummary.errors.length} unreachable)` : ""}`
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRefreshSummary(null)}
            className="text-[13px] font-medium underline cursor-pointer"
          >
            {t("Ẩn", "Dismiss")}
          </button>
        </div>
      )}

      {refreshError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-2.5 text-sm text-crimson-ink"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{refreshError}</span>
          </span>
          <button
            type="button"
            onClick={() => setRefreshError(null)}
            className="text-[13px] font-medium underline cursor-pointer"
          >
            {t("Đóng", "Close")}
          </button>
        </div>
      )}

      {/* Collapsible Live AI Sources Whitelist Card */}
      {configOpen && (
        <section
          aria-label={t("Cấu hình nguồn tin AI", "AI Digest Sources Configuration")}
          className="codex-card p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Rss className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
              <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                {t("Danh sách nguồn tin AI đang theo dõi", "Subscribed AI Feed Sources")}
              </h2>
            </div>
            {sourcesQuery.data && (
              <span className="rounded-full border border-aged-stone bg-vellum px-2.5 py-0.5 text-[12px] font-medium text-muted-stone tabular-nums">
                {sources.filter((s) => s.enabled).length}/{sources.length}{" "}
                {t("nguồn đang bật", "enabled")}
              </span>
            )}
          </div>

          {sourceNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-xl border border-olive/50 bg-olive-tint px-4 py-2 text-sm text-olive-ink"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{sourceNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => setSourceNotice(null)}
                className="text-[13px] font-medium underline cursor-pointer"
              >
                {t("Ẩn", "Dismiss")}
              </button>
            </div>
          )}

          {sourceError && (
            <p role="alert" className="text-sm text-crimson-ink">
              {sourceError}
            </p>
          )}

          {/* Add New AI Source Form */}
          <form onSubmit={(e) => void handleAddSource(e)} className="grid grid-cols-1 md:grid-cols-12 gap-2.5" noValidate>
            <div className="md:col-span-3">
              <label htmlFor="digest-source-name" className="sr-only">
                {t("Tên nguồn tin", "Source name")}
              </label>
              <input
                id="digest-source-name"
                type="text"
                value={newSourceName}
                onChange={(e) => {
                  setNewSourceName(e.target.value);
                  if (sourceError) setSourceError(null);
                }}
                placeholder={t("Tên nguồn (VD: Simon Willison)", "Source name (e.g. Simon Willison)")}
                className="w-full rounded-xl border border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink"
              />
            </div>

            <div className="md:col-span-5">
              <label htmlFor="digest-source-url" className="sr-only">
                {t("Đường dẫn RSS hoặc Blog", "RSS or Blog URL")}
              </label>
              <input
                id="digest-source-url"
                type="url"
                value={newFeedUrl}
                onChange={(e) => {
                  setNewFeedUrl(e.target.value);
                  if (sourceError) setSourceError(null);
                }}
                placeholder="https://simonwillison.net/atom/everything/"
                className="w-full rounded-xl border border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="digest-source-type" className="sr-only">
                {t("Loại nguồn", "Source type")}
              </label>
              <select
                id="digest-source-type"
                value={newSourceType}
                onChange={(e) => setNewSourceType(e.target.value as DigestSourceType)}
                className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
              >
                <option value="rss">RSS / Atom</option>
                <option value="blog">{t("Blog kỹ thuật", "Tech Blog")}</option>
                <option value="changelog">{t("Nhật ký phát hành", "Changelog")}</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={createSourceMutation.isPending}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-3.5 py-2 text-sm font-medium text-sidebar-ink cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>
                  {createSourceMutation.isPending
                    ? t("Đang thêm...", "Adding...")
                    : t("Thêm nguồn", "Add Source")}
                </span>
              </button>
            </div>
          </form>

          {/* Persisted DB Sources List */}
          {sourcesQuery.isLoading && (
            <p className="text-sm text-muted-stone">
              {t("Đang tải danh sách nguồn tin AI...", "Loading AI feed sources...")}
            </p>
          )}

          {sourcesQuery.isError && (
            <p role="alert" className="text-sm text-crimson-ink">
              {t(
                "Không thể tải danh sách nguồn tin AI từ máy chủ.",
                "Failed to load AI feed sources from server."
              )}
            </p>
          )}

          {!sourcesQuery.isLoading && !sourcesQuery.isError && sources.length === 0 && (
            <p className="text-sm text-muted-stone">
              {t(
                "Chưa có nguồn tin AI nào được khai báo. Thêm RSS hoặc blog kỹ thuật ở khung trên để bắt đầu.",
                "No AI feed sources added yet. Add an RSS feed or tech blog above to get started."
              )}
            </p>
          )}

          {sources.length > 0 && (
            <ul className="divide-y divide-aged-stone/60 rounded-xl border border-aged-stone bg-white/80">
              {sources.map((src) => {
                const isBusy = busySourceId === src.id;
                return (
                  <li
                    key={src.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-iron-ink">
                          {src.name}
                        </span>
                        <span className="rounded-md border border-aged-stone bg-parchment/75 px-2 py-0.5 text-[12px] text-muted-stone">
                          {SOURCE_TYPE_LABELS[src.source_type]?.[locale] ?? src.source_type}
                        </span>
                        {src.last_fetched_at && (
                          <span className="text-[12px] text-muted-stone tabular-nums">
                            · {t("Lấy gần nhất", "Last fetched")}:{" "}
                            {formatVnDateTime(src.last_fetched_at, locale)}
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-slate-ink truncate">
                        {isSafeHttpUrl(src.feed_url)
                          ? src.feed_url
                          : t("URL không hợp lệ", "Invalid URL")}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-[13px] font-medium text-iron-ink cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isBusy}
                          aria-label={t(
                            `Bật hoặc tắt nguồn ${src.name}`,
                            `Toggle source ${src.name}`
                          )}
                          checked={src.enabled}
                          onChange={(e) =>
                            void handleToggleSourceEnabled(src.id, e.target.checked)
                          }
                          className="w-4 h-4 accent-forest-moss rounded cursor-pointer"
                        />
                        <span>{src.enabled ? t("Đang bật", "Enabled") : t("Đang tắt", "Disabled")}</span>
                      </label>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteSource(src.id, src.name)}
                        aria-label={t(`Xóa nguồn ${src.name}`, `Delete source ${src.name}`)}
                        className="p-1.5 rounded-lg border border-wax-crimson/40 text-crimson-ink hover:bg-crimson-tint cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* 3-Day Rolling Date Pills + Saved Filter */}
      <nav
        aria-label={t("Chọn ngày bản tin", "Select digest date")}
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-aged-stone bg-parchment/80 px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-stone mr-1">
            <Calendar className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
            <span>{t("Theo ngày:", "By date:")}</span>
          </span>

          {availableDates.length === 0 ? (
            <span className="text-[13px] text-muted-stone">{t("Hôm nay", "Today")}</span>
          ) : (
            availableDates.map((dateStr, index) => {
              const isSelected = !savedOnly && activeDate === dateStr;
              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => {
                    setSavedOnly(false);
                    setSelectedDate(dateStr);
                  }}
                  aria-pressed={isSelected}
                  className={`rounded-full px-3.5 py-1 text-[13px] font-medium border transition cursor-pointer tabular-nums ${
                    isSelected
                      ? "bg-forest-moss text-sidebar-ink border-forest-moss"
                      : "bg-vellum text-iron-ink border-aged-stone hover:bg-white/80"
                  }`}
                >
                  {index === 0
                    ? t(
                        `Mới nhất (${formatVnShortDate(dateStr)})`,
                        `Latest (${formatVnShortDate(dateStr)})`
                      )
                    : formatVnShortDate(dateStr)}
                </button>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => setSavedOnly((prev) => !prev)}
          aria-pressed={savedOnly}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[13px] font-medium border transition cursor-pointer tabular-nums ${
            savedOnly
              ? "bg-ochre text-sidebar-ink border-ochre"
              : "bg-vellum text-iron-ink border-aged-stone hover:bg-ochre-tint"
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t(`Đã lưu (${savedCount})`, `Saved (${savedCount})`)}</span>
        </button>
      </nav>

      {/* Feed Error */}
      {digestQuery.isError && (
        <div
          role="alert"
          className="codex-card border-wax-crimson/45 p-5 flex flex-wrap items-center justify-between gap-3 text-sm text-crimson-ink"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {digestQuery.error instanceof Error
                ? digestQuery.error.message
                : t("Không tải được dữ liệu bảng tin.", "Failed to load digest feed.")}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void digestQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum px-3 py-1.5 text-sm font-medium text-iron-ink hover:bg-parchment cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>{t("Thử lại", "Retry")}</span>
          </button>
        </div>
      )}

      {/* Feed Loading Skeleton */}
      {digestQuery.isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 codex-card" />
          ))}
        </div>
      )}

      {/* Daily Digest Articles */}
      {!digestQuery.isLoading && !digestQuery.isError && items.length === 0 && (
        <div className="codex-card p-8 text-center space-y-2">
          <p className="font-serif text-[18px] font-semibold text-iron-ink">
            {savedOnly
              ? t("Chưa có bài viết nào được lưu", "No saved articles yet")
              : t("Chưa có bản tin cho ngày đã chọn", "No digest items for the selected date")}
          </p>
          <p className="text-sm text-muted-stone">
            {savedOnly
              ? t(
                  `Nhấn nút Lưu ở góc bài viết để giữ lại đọc bất cứ lúc nào (bài đã lưu không tự xóa sau ${retentionDays} ngày).`,
                  `Click Save on any article to keep it for later (saved articles do not expire after ${retentionDays} days).`
                )
              : t(
                  "Chọn một ngày khác ở thanh phía trên hoặc nhấn Cập nhật tin AI để lấy bài mới từ các nguồn theo dõi.",
                  "Pick another date above or click Refresh AI News to fetch the latest posts."
                )}
          </p>
        </div>
      )}

      {!digestQuery.isLoading && !digestQuery.isError && items.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const isToggling = togglingId === item.id;
            const safeExternal = isSafeHttpUrl(item.source_url);

            return (
              <article
                key={item.id}
                onClick={() => onOpenDigestReader(item)}
                className="codex-card-interactive p-5 flex flex-col justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-2.5">
                  {/* Decluttered 1-Line Meta + Save */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-muted-stone tabular-nums truncate">
                      {item.source_name} · {formatVnShortDate(item.published_date)}
                    </span>

                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleSave(item.id);
                      }}
                      aria-pressed={item.is_saved}
                      aria-label={
                        item.is_saved
                          ? t(`Bỏ lưu ${item.title}`, `Unsave ${item.title}`)
                          : t(`Lưu bài ${item.title}`, `Save ${item.title}`)
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition cursor-pointer shrink-0 ${
                        item.is_saved
                          ? "border-ochre/65 bg-ochre-tint text-ochre-ink"
                          : "border-aged-stone bg-white/80 text-muted-stone hover:text-iron-ink"
                      } disabled:opacity-60`}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${item.is_saved ? "fill-current" : ""}`}
                        aria-hidden="true"
                      />
                      <span>{item.is_saved ? t("Đã lưu", "Saved") : t("Lưu", "Save")}</span>
                    </button>
                  </div>

                  {/* Calm Serif Title & Concise 2-Line Summary */}
                  <h2 className="font-serif text-[17px] leading-snug font-semibold text-iron-ink line-clamp-2">
                    {item.title}
                  </h2>

                  <p className="text-sm leading-relaxed text-muted-stone line-clamp-2">
                    {item.summary}
                  </p>
                </div>

                {/* Minimal Card Footer */}
                <div className="pt-3 border-t border-aged-stone/60 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDigestReader(item);
                    }}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-forest-moss hover:text-forest-deep cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t("Đọc nhanh", "Quick Read")}</span>
                  </button>

                  {safeExternal && (
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={t(`Đọc bài gốc: ${item.title}`, `Read original: ${item.title}`)}
                      title={t("Đọc bài gốc", "Read original")}
                      className="inline-flex items-center gap-1 rounded-lg p-1.5 text-slate-ink hover:bg-slate-tint transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
