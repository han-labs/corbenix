import { useEffect, useState, type FormEvent } from "react";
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
  X,
} from "lucide-react";
import { useDigestFeedQuery, useToggleDigestSaveMutation } from "../api/hooks";
import type { DigestCategory, DigestItem } from "../types/corbenix";
import { formatVnShortDate, isSafeHttpUrl } from "../utils/format";

const STORAGE_KEY = "corbenix_digest_prefs_v1";

interface DigestPrefs {
  handles: string[];
  rssUrls: string[];
  scheduleTime: string;
  filterDrama: boolean;
  verifyCitations: boolean;
}

const DEFAULT_PREFS: DigestPrefs = {
  handles: ["@karpathy", "@simonw", "@LangChainAI", "@AnthropicAI"],
  rssUrls: ["https://simonwillison.net/atom/everything/"],
  scheduleTime: "12:30",
  filterDrama: true,
  verifyCitations: true,
};

function loadDigestPrefs(): DigestPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<DigestPrefs>;
    return {
      handles: Array.isArray(parsed.handles) ? parsed.handles : DEFAULT_PREFS.handles,
      rssUrls: Array.isArray(parsed.rssUrls) ? parsed.rssUrls : DEFAULT_PREFS.rssUrls,
      scheduleTime:
        typeof parsed.scheduleTime === "string" ? parsed.scheduleTime : DEFAULT_PREFS.scheduleTime,
      filterDrama:
        typeof parsed.filterDrama === "boolean" ? parsed.filterDrama : DEFAULT_PREFS.filterDrama,
      verifyCitations:
        typeof parsed.verifyCitations === "boolean"
          ? parsed.verifyCitations
          : DEFAULT_PREFS.verifyCitations,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

const CATEGORY_META: Record<DigestCategory, { label: string; badgeClass: string }> = {
  ai_models: {
    label: "AI & Mô hình",
    badgeClass: "bg-slate-tint text-slate-ink border-slate-ink/35",
  },
  engineering: {
    label: "Kỹ thuật hệ thống",
    badgeClass: "bg-olive-tint text-olive-ink border-olive/40",
  },
  big_tech: {
    label: "Big Tech",
    badgeClass: "bg-ochre-tint text-ochre-ink border-ochre/45",
  },
  tooling: {
    label: "Công cụ",
    badgeClass: "bg-parchment text-iron-ink border-aged-stone",
  },
};

const FALLBACK_CATEGORY_META = {
  label: "Tin công nghệ",
  badgeClass: "bg-parchment text-muted-stone border-aged-stone",
};

export interface DigestViewProps {
  onOpenDigestReader: (item: DigestItem) => void;
}

export function DigestView({ onOpenDigestReader }: DigestViewProps) {
  const [prefs, setPrefs] = useState<DigestPrefs>(() => loadDigestPrefs());
  const [configOpen, setConfigOpen] = useState(false);
  const [newHandle, setNewHandle] = useState("");
  const [newRssUrl, setNewRssUrl] = useState("");
  const [rssError, setRssError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [savedOnly, setSavedOnly] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const digestQuery = useDigestFeedQuery(
    savedOnly ? { saved_only: true } : { date: selectedDate, saved_only: false },
    true
  );
  const toggleSaveMutation = useToggleDigestSaveMutation();

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage failures
    }
  }, [prefs]);

  const handleAddHandle = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = newHandle.trim().replace(/^@+/, "");
    if (!cleaned) return;
    const handle = `@${cleaned}`;
    if (!prefs.handles.includes(handle)) {
      setPrefs((prev) => ({ ...prev, handles: [...prev.handles, handle] }));
      setSavedToast(true);
    }
    setNewHandle("");
  };

  const handleAddRss = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newRssUrl.trim();
    if (!trimmed) return;
    if (!isSafeHttpUrl(trimmed)) {
      setRssError("Đường dẫn RSS/Blog cần bắt đầu bằng http:// hoặc https://.");
      return;
    }
    setRssError(null);
    if (!prefs.rssUrls.includes(trimmed)) {
      setPrefs((prev) => ({ ...prev, rssUrls: [...prev.rssUrls, trimmed] }));
      setSavedToast(true);
    }
    setNewRssUrl("");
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
  const retentionDays = feed?.retention_days ?? 7;

  return (
    <div className="space-y-5">
      {/* Header + Collapsible Sources Trigger */}
      <header className="codex-card px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
            Bảng tin
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Tổng hợp tin AI, công nghệ và xã hội theo ngày — gọn thẳng điểm cốt lõi, không giật tít.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] text-muted-stone tabular-nums">
            Tin chưa lưu tự dọn sau {retentionDays} ngày
          </span>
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

      {/* Collapsible Config Panel (single clean card) */}
      {configOpen && (
        <section
          aria-label="Cấu hình nguồn tin và lịch gom tin"
          className="codex-card p-5 sm:p-6 space-y-5"
        >
          {savedToast && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-xl border border-olive/50 bg-olive-tint px-4 py-2 text-sm text-olive-ink"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Đã cập nhật danh sách nguồn theo dõi.</span>
              </span>
              <button
                type="button"
                onClick={() => setSavedToast(false)}
                className="text-[13px] font-medium underline cursor-pointer"
              >
                Ẩn
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* X Handles */}
            <div className="space-y-3.5">
              <h2 className="font-serif text-[17px] font-semibold text-iron-ink">
                Tài khoản X (Twitter) theo dõi
              </h2>

              <form onSubmit={handleAddHandle} className="flex gap-2">
                <label htmlFor="add-x-handle" className="sr-only">
                  Thêm tài khoản X
                </label>
                <input
                  id="add-x-handle"
                  type="text"
                  value={newHandle}
                  onChange={(e) => setNewHandle(e.target.value)}
                  placeholder="Ví dụ: @levelsio hoặc karpathy"
                  className="flex-1 rounded-xl border border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-forest-moss hover:bg-forest-deep px-4 py-2 text-sm font-medium text-sidebar-ink cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Thêm tài khoản</span>
                </button>
              </form>

              <ul className="flex flex-wrap gap-2">
                {prefs.handles.map((handle) => (
                  <li
                    key={handle}
                    className="inline-flex items-center gap-1.5 rounded-full border border-aged-stone bg-vellum/80 px-3 py-1 text-sm font-medium text-iron-ink"
                  >
                    <span>{handle}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPrefs((prev) => ({
                          ...prev,
                          handles: prev.handles.filter((h) => h !== handle),
                        }))
                      }
                      aria-label={`Bỏ theo dõi ${handle}`}
                      className="p-0.5 rounded-full text-muted-stone hover:text-crimson-ink cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* RSS + Filters */}
            <div className="space-y-3.5">
              <div className="flex items-center gap-2">
                <Rss className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
                <h2 className="font-serif text-[17px] font-semibold text-iron-ink">
                  Nguồn RSS &amp; Bộ lọc chất lượng
                </h2>
              </div>

              <form onSubmit={handleAddRss} className="space-y-2" noValidate>
                <div className="flex gap-2">
                  <label htmlFor="add-rss-url" className="sr-only">
                    Thêm liên kết RSS hoặc blog kỹ thuật
                  </label>
                  <input
                    id="add-rss-url"
                    type="url"
                    value={newRssUrl}
                    onChange={(e) => {
                      setNewRssUrl(e.target.value);
                      if (rssError) setRssError(null);
                    }}
                    placeholder="https://blog.example.com/feed.xml"
                    className="flex-1 rounded-xl border border-aged-stone bg-white/85 px-3.5 py-2 text-sm text-iron-ink"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Thêm RSS</span>
                  </button>
                </div>
                {rssError && (
                  <p role="alert" className="text-[13px] text-crimson-ink">
                    {rssError}
                  </p>
                )}
              </form>

              {prefs.rssUrls.length > 0 && (
                <ul className="space-y-1.5">
                  {prefs.rssUrls.map((url) => (
                    <li
                      key={url}
                      className="flex items-center justify-between gap-2 rounded-xl border border-aged-stone/75 bg-white/75 px-3 py-1.5 text-[13px] text-iron-ink"
                    >
                      <span className="truncate">{url}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPrefs((prev) => ({
                            ...prev,
                            rssUrls: prev.rssUrls.filter((u) => u !== url),
                          }))
                        }
                        aria-label={`Xóa nguồn RSS ${url}`}
                        className="p-1 text-muted-stone hover:text-crimson-ink cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="pt-2 border-t border-aged-stone/70 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="digest-time" className="text-sm font-medium text-iron-ink">
                    Giờ gom bản tin hằng ngày
                  </label>
                  <input
                    id="digest-time"
                    type="time"
                    value={prefs.scheduleTime}
                    onChange={(e) => setPrefs((prev) => ({ ...prev, scheduleTime: e.target.value }))}
                    className="rounded-xl border border-aged-stone bg-white/85 px-3 py-1 text-sm tabular-nums text-iron-ink"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.filterDrama}
                    onChange={(e) =>
                      setPrefs((prev) => ({ ...prev, filterDrama: e.target.checked }))
                    }
                    className="w-4 h-4 accent-forest-moss rounded cursor-pointer"
                  />
                  <span>Lọc bỏ bài giật tít / tranh cãi không dẫn chứng</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.verifyCitations}
                    onChange={(e) =>
                      setPrefs((prev) => ({ ...prev, verifyCitations: e.target.checked }))
                    }
                    className="w-4 h-4 accent-forest-moss rounded cursor-pointer"
                  />
                  <span>Ưu tiên nguồn gốc &amp; trích dẫn công bố kỹ thuật</span>
                </label>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 7-Day Rolling Date Pills + Saved Filter */}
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
              ? "Nhấn nút Lưu ở góc bài viết để giữ lại đọc bất cứ lúc nào (bài đã lưu không tự dọn sau 7 ngày)."
              : "Chọn một ngày khác ở thanh phía trên hoặc kiểm tra nguồn RSS / X trong phần cấu hình."}
          </p>
        </div>
      )}

      {!digestQuery.isLoading && !digestQuery.isError && items.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const cat = CATEGORY_META[item.category] ?? FALLBACK_CATEGORY_META;
            const isToggling = togglingId === item.id;
            const safeExternal = isSafeHttpUrl(item.source_url);

            return (
              <article
                key={item.id}
                onClick={() => onOpenDigestReader(item)}
                className="codex-card-interactive p-5 flex flex-col justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-3">
                  {/* Meta Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[12px] font-medium ${cat.badgeClass}`}
                      >
                        {cat.label}
                      </span>
                      <span className="text-[12px] font-medium text-muted-stone tabular-nums">
                        {item.source_name} · {formatVnShortDate(item.published_date)}
                      </span>
                    </div>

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

                  {/* Honest Title & Summary */}
                  <h2 className="font-serif text-[17px] leading-snug font-semibold text-iron-ink">
                    {item.title}
                  </h2>

                  <p className="text-sm leading-relaxed text-muted-stone line-clamp-3">
                    {item.summary}
                  </p>

                  {/* Key Takeaways Preview */}
                  {item.key_takeaways.length > 0 && (
                    <div className="rounded-xl border border-aged-stone/75 bg-vellum/75 px-3 py-2.5 space-y-1">
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-ink">
                        Điểm cốt lõi
                      </p>
                      <ul className="space-y-1 text-[13px] text-iron-ink list-disc list-inside">
                        {item.key_takeaways.slice(0, 2).map((point, idx) => (
                          <li key={idx} className="leading-snug line-clamp-2">
                            {point}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Card Footer */}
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
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-ink hover:underline"
                    >
                      <span>Đọc bài gốc</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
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
