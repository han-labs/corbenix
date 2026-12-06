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
import type {
  DigestItem,
  DigestRefreshResponse,
  DigestSourceType,
} from "../types/corbenix";
import { formatVnDateTime, formatVnShortDate, isSafeHttpUrl } from "../utils/format";

const SOURCE_TYPE_LABELS: Record<DigestSourceType, string> = {
  rss: "RSS / Atom",
  blog: "Blog kỹ thuật",
  changelog: "Nhật ký phát hành",
};

export interface DigestViewProps {
  onOpenDigestReader: (item: DigestItem) => void;
}

export function DigestView({ onOpenDigestReader }: DigestViewProps) {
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
      setSourceError("Vui lòng nhập tên nguồn tin.");
      return;
    }
    if (!isSafeHttpUrl(trimmedUrl)) {
      setSourceError("Đường dẫn RSS/Blog cần bắt đầu bằng http:// hoặc https://.");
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
      setSourceNotice(`Đã thêm nguồn "${trimmedName}" vào danh sách theo dõi.`);
    } catch (err) {
      setSourceError(
        err instanceof Error ? err.message : "Không thể thêm nguồn tin mới."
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
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái nguồn."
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
      setSourceNotice(`Đã xóa nguồn "${sourceName}".`);
    } catch (err) {
      setSourceError(
        err instanceof Error ? err.message : "Không thể xóa nguồn tin này."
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
          : "Không thể cập nhật bản tin từ các nguồn AI lúc này."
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
            Bảng tin
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Tổng hợp tin AI, công nghệ và kỹ thuật theo ngày — gọn thẳng điểm cốt lõi, kiểm chứng nguồn gốc.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[13px] text-muted-stone tabular-nums mr-1">
            Tin chưa lưu tự xóa sau {retentionDays} ngày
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
            <span>{refreshMutation.isPending ? "Đang cập nhật..." : "Cập nhật tin AI"}</span>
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
            <span>Cấu hình nguồn tin</span>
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
              Đã kiểm tra {refreshSummary.sources_checked} nguồn · Đăng{" "}
              {refreshSummary.published} bài mới · Lọc{" "}
              {refreshSummary.drama_filtered} tin giật tít
              {refreshSummary.deduped > 0 ? ` · Bỏ qua ${refreshSummary.deduped} tin trùng` : ""}
              {refreshSummary.errors.length > 0
                ? ` (${refreshSummary.errors.length} nguồn chưa phản hồi)`
                : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRefreshSummary(null)}
            className="text-[13px] font-medium underline cursor-pointer"
          >
            Ẩn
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
            Đóng
          </button>
        </div>
      )}

      {/* Collapsible Live AI Sources Whitelist Card */}
      {configOpen && (
        <section
          aria-label="Cấu hình nguồn tin AI"
          className="codex-card p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Rss className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
              <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                Danh sách nguồn tin AI đang theo dõi
              </h2>
            </div>
            {sourcesQuery.data && (
              <span className="rounded-full border border-aged-stone bg-vellum px-2.5 py-0.5 text-[12px] font-medium text-muted-stone tabular-nums">
                {sources.filter((s) => s.enabled).length}/{sources.length} nguồn đang bật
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
                Ẩn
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
                Tên nguồn tin
              </label>
              <input
                id="digest-source-name"
                type="text"
                value={newSourceName}
                onChange={(e) => {
                  setNewSourceName(e.target.value);
                  if (sourceError) setSourceError(null);
                }}
                placeholder="Tên nguồn (VD: Simon Willison)"
                className="w-full rounded-xl border border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink"
              />
            </div>

            <div className="md:col-span-5">
              <label htmlFor="digest-source-url" className="sr-only">
                Đường dẫn RSS hoặc Blog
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
                Loại nguồn
              </label>
              <select
                id="digest-source-type"
                value={newSourceType}
                onChange={(e) => setNewSourceType(e.target.value as DigestSourceType)}
                className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
              >
                <option value="rss">RSS / Atom</option>
                <option value="blog">Blog kỹ thuật</option>
                <option value="changelog">Nhật ký phát hành</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={createSourceMutation.isPending}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-3.5 py-2 text-sm font-medium text-sidebar-ink cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{createSourceMutation.isPending ? "Đang thêm..." : "Thêm nguồn"}</span>
              </button>
            </div>
          </form>

          {/* Persisted DB Sources List */}
          {sourcesQuery.isLoading && (
            <p className="text-sm text-muted-stone">Đang tải danh sách nguồn tin AI...</p>
          )}

          {sourcesQuery.isError && (
            <p role="alert" className="text-sm text-crimson-ink">
              Không thể tải danh sách nguồn tin AI từ máy chủ.
            </p>
          )}

          {!sourcesQuery.isLoading && !sourcesQuery.isError && sources.length === 0 && (
            <p className="text-sm text-muted-stone">
              Chưa có nguồn tin AI nào được khai báo. Thêm RSS hoặc blog kỹ thuật ở khung trên để bắt đầu.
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
                          {SOURCE_TYPE_LABELS[src.source_type] ?? src.source_type}
                        </span>
                        {src.last_fetched_at && (
                          <span className="text-[12px] text-muted-stone tabular-nums">
                            · Lấy gần nhất: {formatVnDateTime(src.last_fetched_at)}
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-slate-ink truncate">
                        {isSafeHttpUrl(src.feed_url)
                          ? src.feed_url
                          : "URL không hợp lệ"}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-[13px] font-medium text-iron-ink cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isBusy}
                          aria-label={`Bật hoặc tắt nguồn ${src.name}`}
                          checked={src.enabled}
                          onChange={(e) =>
                            void handleToggleSourceEnabled(src.id, e.target.checked)
                          }
                          className="w-4 h-4 accent-forest-moss rounded cursor-pointer"
                        />
                        <span>{src.enabled ? "Đang bật" : "Đang tắt"}</span>
                      </label>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteSource(src.id, src.name)}
                        aria-label={`Xóa nguồn ${src.name}`}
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
        aria-label="Chọn ngày bản tin"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-aged-stone bg-parchment/80 px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-stone mr-1">
            <Calendar className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
            <span>Theo ngày:</span>
          </span>

          {availableDates.length === 0 ? (
            <span className="text-[13px] text-muted-stone">Hôm nay</span>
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
                  {index === 0 ? `Mới nhất (${formatVnShortDate(dateStr)})` : formatVnShortDate(dateStr)}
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
          <span>Đã lưu ({savedCount})</span>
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
                : "Không tải được dữ liệu bảng tin."}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void digestQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum px-3 py-1.5 text-sm font-medium text-iron-ink hover:bg-parchment cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Thử lại</span>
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
            {savedOnly ? "Chưa có bài viết nào được lưu" : "Chưa có bản tin cho ngày đã chọn"}
          </p>
          <p className="text-sm text-muted-stone">
            {savedOnly
              ? `Nhấn nút Lưu ở góc bài viết để giữ lại đọc bất cứ lúc nào (bài đã lưu không tự xóa sau ${retentionDays} ngày).`
              : "Chọn một ngày khác ở thanh phía trên hoặc nhấn Cập nhật tin AI để lấy bài mới từ các nguồn theo dõi."}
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
                      aria-label={item.is_saved ? `Bỏ lưu ${item.title}` : `Lưu bài ${item.title}`}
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
                      <span>{item.is_saved ? "Đã lưu" : "Lưu"}</span>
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
                    <span>Đọc nhanh</span>
                  </button>

                  {safeExternal && (
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Đọc bài gốc: ${item.title}`}
                      title="Đọc bài gốc"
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
