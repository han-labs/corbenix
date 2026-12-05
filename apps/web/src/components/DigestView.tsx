import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, ExternalLink, Info, Newspaper, Plus, Rss, X } from "lucide-react";
import { isSafeHttpUrl } from "../utils/format";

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

const PREVIEW_DIGEST_ITEMS = [
  {
    id: "preview-1",
    source: "@karpathy · Phase 3 Xem trước",
    title: "Kiến trúc Agent đáng tin cho công việc cá nhân: Tách xác định SQL và bước LLM nhỏ gọn",
    summary:
      "Thay vì để mô hình tự quyết toàn bộ luồng dữ liệu, các hệ thống ổn định luôn lưu bản gốc trước và kiểm soát bước sửa/xóa bằng xác nhận con người.",
    url: "https://x.com/karpathy",
    tag: "Kiến trúc AI",
  },
  {
    id: "preview-2",
    source: "@simonw · Phase 3 Xem trước",
    title: "Hybrid Search kết hợp Full-Text + Vector 768 chiều cho kho ghi chú tiếng Việt",
    summary:
      "Bộ đôi unaccent/TSVector và cosine similarity cùng Reciprocal Rank Fusion cho kết quả tra cứu chính xác cả khi gõ thiếu dấu.",
    url: "https://simonwillison.net/",
    tag: "Tìm kiếm & Bộ nhớ",
  },
  {
    id: "preview-3",
    source: "@LangChainAI · Phase 3 Xem trước",
    title: "Checkpoint PostgreSQL giúp giữ nguyên trạng thái tạm dừng khi khởi động lại máy chủ",
    summary:
      "Khi lưu checkpoint trên Postgres thay vì bộ nhớ tạm, quy trình chờ duyệt không bị mất dấu dù dịch vụ API khởi động lại giữa chừng.",
    url: "https://langchain.com/",
    tag: "Độ bền hệ thống",
  },
] as const;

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

export function DigestView() {
  const [prefs, setPrefs] = useState<DigestPrefs>(() => loadDigestPrefs());
  const [newHandle, setNewHandle] = useState("");
  const [newRssUrl, setNewRssUrl] = useState("");
  const [rssError, setRssError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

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

  return (
    <div className="space-y-6">
      <header className="codex-card px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
            Bảng tin
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Cấu hình nguồn tin công nghệ từ X (Twitter) và blog kỹ thuật để gom gọn mỗi trưa.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-ochre/60 bg-ochre-tint px-3.5 py-1 text-[13px] font-medium text-ochre-ink">
          <Info className="w-4 h-4" aria-hidden="true" />
          <span>Xem trước · Phase 3</span>
        </span>
      </header>

      <div
        role="status"
        className="rounded-xl border-[1.5px] border-aged-stone bg-ochre-tint/65 px-4 py-3 text-sm text-ochre-ink flex items-start gap-2.5"
      >
        <Newspaper className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Giao diện xem trước — Tự động thu thập &amp; lọc tin từ X (Twitter) sẽ kích hoạt ở Phase 3. Danh sách nguồn theo dõi dưới đây được lưu sẵn trên trình duyệt của bạn.
        </span>
      </div>

      {savedToast && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-olive/50 bg-olive-tint px-4 py-2 text-sm text-olive-ink"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>Đã cập nhật cấu hình nguồn tin vào trình duyệt.</span>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* X Handles Config */}
        <section className="codex-card p-5 sm:p-6 space-y-4">
          <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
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
        </section>

        {/* RSS + Filter Options */}
        <section className="codex-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Rss className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
            <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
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
                onChange={(e) => setPrefs((prev) => ({ ...prev, filterDrama: e.target.checked }))}
                className="rounded border-aged-stone text-forest-moss cursor-pointer"
              />
              <span>Lọc bớt tin drama / giật tít gây nhiễu</span>
            </label>

            <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.verifyCitations}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, verifyCitations: e.target.checked }))
                }
                className="rounded border-aged-stone text-forest-moss cursor-pointer"
              />
              <span>Luôn kèm đường dẫn trích dẫn nguồn gốc</span>
            </label>
          </div>
        </section>
      </div>

      {/* Preview Digest Cards */}
      <section className="space-y-3">
        <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
          Bản tin mẫu (Xem trước bố cục Phase 3)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PREVIEW_DIGEST_ITEMS.map((item) => (
            <article key={item.id} className="codex-card p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="font-medium text-forest-ink">{item.source}</span>
                  <span className="rounded-md border border-slate-blue/45 bg-slate-tint px-2 py-0.5 text-slate-ink">
                    {item.tag}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-iron-ink leading-snug">{item.title}</h3>
                <p className="text-[13px] text-muted-stone leading-relaxed">{item.summary}</p>
              </div>
              {isSafeHttpUrl(item.url) && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-ink hover:underline"
                >
                  <span>Đọc nguồn gốc</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
