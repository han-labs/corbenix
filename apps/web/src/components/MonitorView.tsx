import { useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Cpu,
  Settings2,
  TrendingUp,
} from "lucide-react";
import {
  useAiSurfacesQuery,
  useTelemetrySummaryQuery,
  useTelemetryTracesPagedQuery,
} from "../api/hooks";
import { useLocale, type Locale } from "../i18n/LocaleContext";
import type { AiSurfaceItem, AiSurfaceStatus } from "../types/corbenix";
import { currentVnYearMonth, formatUsd, formatVnDateTime } from "../utils/format";

const PAGE_SIZE = 15;

const SURFACE_EN_LABELS: Record<string, { name: string; areaLabel: string }> = {
  quick_capture: { name: "Quick Capture & Extraction", areaLabel: "Board" },
  voice_stt: { name: "Voice Dictation (STT)", areaLabel: "Board" },
  semantic_search: { name: "Semantic Search & RAG", areaLabel: "Knowledge" },
  digest_curator: { name: "Digest Curation & Grounding", areaLabel: "Digest" },
  daily_rhythm: { name: "Daily Brief & Telegram", areaLabel: "Schedule" },
  sandbox_agent: { name: "Quick Sandbox Test", areaLabel: "AI Agent" },
  liod_chat: { name: "Liod Agent Chat", areaLabel: "Board" },
  agent_chat: { name: "Liod Agent Chat", areaLabel: "AI Agent" },
};

const STATIC_NOTES_EN: Record<string, string> = {
  "Đã tắt phân tách tự động bằng AI.": "AI automatic task extraction is disabled.",
  "Đang chạy chế độ ngoại tuyến (Stub).": "Running in offline mode (Stub).",
  "Chuyển giọng nói đang tắt.": "Speech-to-text is disabled.",
  "Chế độ ngoại tuyến (Stub); nối Groq Whisper để đọc âm thanh thật.":
    "Offline mode (Stub); connect Groq Whisper to transcribe live audio.",
  "Sẵn sàng nhận diện giọng nói Groq Whisper.": "Groq Whisper speech recognition is ready.",
  "Thiếu Groq API Key cho nhận diện giọng nói.": "Missing Groq API key for speech recognition.",
  "Vector 768d ngoại tuyến (Stub) + Full-Text tiếng Việt.":
    "Offline 768d vectors (Stub) + full-text search.",
  "Embedding Gemini kết hợp pgvector & FTS tiếng Việt.":
    "Gemini embeddings combined with pgvector & full-text search.",
  "Tóm tắt Bảng tin đang tắt trong phần Tích hợp.":
    "Digest summarization is disabled in Connections & Tools.",
  "Cửa sổ lưu giữ 3 ngày (bài Đã lưu giữ vĩnh viễn).":
    "3-day rolling retention window (Saved items kept permanently).",
  "Điểm tin sáng / tối đang được tắt trong phần Tích hợp.":
    "Morning & evening briefings are disabled in Connections & Tools.",
  "Telegram đang bật nhưng chưa lưu Bot Token.":
    "Telegram is enabled, but no Bot Token is saved yet.",
};

function formatSurfaceName(surface: AiSurfaceItem, locale: Locale): string {
  if (locale === "en") {
    return SURFACE_EN_LABELS[surface.id]?.name ?? surface.name;
  }
  return surface.name;
}

function formatSurfaceArea(surface: AiSurfaceItem, locale: Locale): string {
  if (locale === "en") {
    return SURFACE_EN_LABELS[surface.id]?.areaLabel ?? surface.area_label;
  }
  return surface.area_label;
}

function formatSurfaceModel(surface: AiSurfaceItem, locale: Locale): string {
  if (surface.provider === "telegram" && /^-?\d+$/.test(surface.model.trim())) {
    return locale === "en" ? "connected" : "đã kết nối";
  }
  return surface.model;
}

function formatSurfaceNotes(notes: string | null | undefined, locale: Locale): string {
  const raw = (notes ?? "").trim();
  if (!raw) {
    return locale === "en"
      ? "AI surface operating normally with default configuration."
      : "Vùng AI đang hoạt động ổn định theo cấu hình mặc định.";
  }

  // Always redact raw numeric Telegram chat IDs across both locales
  const sanitizedVi = raw.replace(/Kênh Telegram bật \(-?\d+\)/g, "Kênh Telegram đã kết nối");
  if (locale !== "en") return sanitizedVi;

  if (STATIC_NOTES_EN[sanitizedVi]) {
    return STATIC_NOTES_EN[sanitizedVi];
  }

  const backupMatch = sanitizedVi.match(/^Dùng model chính \((\d+) dự phòng sẵn sàng\)\.?$/);
  if (backupMatch) {
    const n = Number(backupMatch[1]);
    return `Using primary model (${n} backup${n === 1 ? "" : "s"} ready).`;
  }

  const telegramOnMatch = sanitizedVi.match(
    /^Kênh Telegram (?:đã kết nối|bật(?:\s*\([^)]+\))?);\s*lịch ([^.]+)\.?$/
  );
  if (telegramOnMatch) {
    return `Telegram channel connected; schedule ${telegramOnMatch[1]}.`;
  }

  const webOnlyMatch = sanitizedVi.match(
    /^Điểm tin chạy trên Web \(([^)]+)\);\s*kênh Telegram chưa bật\.?$/
  );
  if (webOnlyMatch) {
    return `Briefings run on Web (${webOnlyMatch[1]}); Telegram channel is off.`;
  }

  const sandboxMatch = sanitizedVi.match(
    /^Thử nhanh 1 lượt với phong cách ([^,]+),\s*ngôn ngữ ([^.]+)\.?$/
  );
  if (sandboxMatch) {
    return `Single-turn sandbox test (${sandboxMatch[1]} style, ${sandboxMatch[2]} language).`;
  }

  const liodMatch = sanitizedVi.match(
    /^LangGraph ReAct \+ (\d+) công cụ thực thi \(HITL cho thao tác sửa\/xóa\);\s*ngôn ngữ ([^.]+)\.?$/
  );
  if (liodMatch) {
    return `LangGraph ReAct + ${liodMatch[1]} tools (approval gate for edits/deletes); language ${liodMatch[2]}.`;
  }

  return sanitizedVi;
}

const SURFACE_STATUS_META: Record<
  AiSurfaceStatus,
  { label: string; labelEn: string; pillClass: string; dotClass: string }
> = {
  active: {
    label: "Đang dùng",
    labelEn: "Active",
    pillClass: "border-olive/45 bg-olive-tint text-olive-ink",
    dotClass: "bg-olive-ink",
  },
  standby: {
    label: "Chờ sẵn",
    labelEn: "Standby",
    pillClass: "border-ochre/45 bg-ochre-tint text-ochre-ink",
    dotClass: "bg-ochre-ink",
  },
  disabled: {
    label: "Đang tắt",
    labelEn: "Disabled",
    pillClass: "border-aged-stone bg-parchment text-muted-stone",
    dotClass: "bg-muted-stone",
  },
  error: {
    label: "Có lỗi",
    labelEn: "Error",
    pillClass: "border-wax-crimson/45 bg-crimson-tint text-crimson-ink",
    dotClass: "bg-wax-crimson",
  },
};

interface MonitorViewProps {
  onOpenAgentConfig?: () => void;
}

export function MonitorView({ onOpenAgentConfig }: MonitorViewProps) {
  const { locale, t } = useLocale();
  const month = currentVnYearMonth();
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [surfacesExpanded, setSurfacesExpanded] = useState(true);
  const [selectedSurfaceId, setSelectedSurfaceId] = useState<string | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [page, setPage] = useState(1);

  const summaryQuery = useTelemetrySummaryQuery(month, true);
  const surfacesQuery = useAiSurfacesQuery(month, true);
  const tracesQuery = useTelemetryTracesPagedQuery(page, PAGE_SIZE, true);

  const summary = summaryQuery.data;
  const surfaces = surfacesQuery.data?.surfaces ?? [];
  const paged = tracesQuery.data;
  const traces = paged?.items ?? [];
  const totalRecords = paged?.total ?? 0;
  const currentPage = paged?.page ?? page;
  const totalPages = Math.max(1, paged?.total_pages ?? 1);

  const budget = summary?.monthly_budget_usd ?? 5;
  const actualCost = summary?.total_cost_usd ?? 0;
  const projected = summary?.projected_monthly_cost_usd ?? actualCost;
  const totalTraces = summary?.total_traces ?? 0;
  const errorCount = summary?.error_count ?? 0;
  const successCount = summary?.success_count ?? Math.max(0, totalTraces - errorCount);
  const successRatePct =
    summary?.success_rate_pct ??
    (totalTraces > 0 ? Math.round((successCount / totalTraces) * 1000) / 10 : 0);

  const budgetPct = Math.min(100, Math.round((projected / Math.max(budget, 0.01)) * 100));
  const budgetBarColor =
    budgetPct >= 100
      ? "bg-wax-crimson"
      : budgetPct >= 80
        ? "bg-ochre"
        : "bg-olive-ink";

  const activeSurface =
    surfaces.find((surface) => surface.id === selectedSurfaceId) ?? surfaces[0] ?? null;
  const activeSurfaceMeta = activeSurface
    ? (SURFACE_STATUS_META[activeSurface.status] ?? SURFACE_STATUS_META.standby)
    : null;
  const activeSurfaceSuccessCount = activeSurface
    ? (activeSurface.success_count ??
        Math.max(0, activeSurface.calls_this_month - activeSurface.error_count))
    : 0;
  const activeSurfaceSuccessRatePct = activeSurface
    ? (activeSurface.success_rate_pct ??
        (activeSurface.calls_this_month > 0
          ? Math.round((activeSurfaceSuccessCount / activeSurface.calls_this_month) * 1000) / 10
          : 0))
    : 0;

  return (
    <div className="space-y-5">
      {/* Compact Toggleable Summary Header */}
      <header className="codex-card px-6 py-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
              {t("Giám sát", "Monitor")}
            </h1>
            <p className="text-sm text-muted-stone tabular-nums">
              {t(
                `Tổng quan chi phí tháng ${month} so với ngân sách và cảnh báo vận hành.`,
                `Monthly cost overview for ${month} against target budget and operational alerts.`
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSummaryExpanded((prev) => !prev)}
            aria-expanded={summaryExpanded}
            className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink transition cursor-pointer"
          >
            <span>
              {summaryExpanded
                ? t("Thu gọn chỉ số", "Hide metrics")
                : t("Chi tiết chỉ số", "View metrics")}
            </span>
            {summaryExpanded ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {summaryQuery.isLoading ? (
          <div className="h-14 rounded-xl bg-parchment/60 animate-pulse border border-aged-stone" />
        ) : (
          <div className="rounded-xl border border-aged-stone bg-vellum/80 px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 sm:min-w-[240px] flex-1">
              <Coins className="w-5 h-5 text-ochre-ink shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-iron-ink">
                    {t("Chi phí tháng này vs Ngân sách", "Monthly Cost vs Budget")}
                  </span>
                  <span className="text-base font-semibold text-iron-ink tabular-nums">
                    {formatUsd(actualCost)}
                    <span className="text-sm font-normal text-muted-stone">
                      {" "}
                      / ${budget.toFixed(2)} ({budgetPct}% {t("dự kiến", "projected")})
                    </span>
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-parchment overflow-hidden border border-aged-stone">
                  <div
                    className={`h-full ${budgetBarColor}`}
                    style={{ width: `${budgetPct}%` }}
                    aria-label={t(
                      `Ước tính đạt ${budgetPct}% ngân sách $${budget.toFixed(2)}`,
                      `Estimated at ${budgetPct}% of $${budget.toFixed(2)} budget`
                    )}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-olive/45 bg-olive-tint px-3 py-1 text-[13px] font-medium text-olive-ink tabular-nums">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {t("Thành công", "Success")}: {successCount} {t("lượt", "runs")} ({successRatePct}%)
                </span>
              </span>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium tabular-nums ${
                  errorCount > 0
                    ? "border-wax-crimson/45 bg-crimson-tint text-crimson-ink"
                    : "border-aged-stone bg-parchment/75 text-muted-stone"
                }`}
              >
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                <span>
                  {t("Lỗi", "Errors")}: {errorCount} {t("lượt", "runs")}
                </span>
              </span>

              {projected > budget && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-wax-crimson/45 bg-crimson-tint px-3 py-1 text-[13px] font-medium text-crimson-ink">
                  <AlertCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{t("Vượt ngưỡng ngân sách dự kiến", "Projected over budget")}</span>
                </span>
              )}
            </div>
          </div>
        )}

        {summaryExpanded && !summaryQuery.isLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-1">
            <div className="rounded-xl border border-olive/40 bg-olive-tint/55 p-4 space-y-1">
              <div className="flex items-center justify-between text-sm text-olive-ink">
                <span className="font-medium">{t("Thành công (Pass)", "Success (Pass)")}</span>
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              </div>
              <p className="text-[20px] font-semibold text-olive-ink tabular-nums">
                {successCount} {t("lượt", "runs")}
              </p>
              <p className="text-[13px] text-olive-ink/90 tabular-nums">
                {t("Tỷ lệ đạt", "Pass rate")}: {successRatePct}%
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-1 ${
                errorCount > 0
                  ? "border-wax-crimson/45 bg-crimson-tint/70 text-crimson-ink"
                  : "border-aged-stone bg-white/75 text-iron-ink"
              }`}
            >
              <div className="flex items-center justify-between text-sm">
                <span className={errorCount > 0 ? "font-medium" : "text-muted-stone"}>
                  {t("Lỗi (Fail)", "Failed")}
                </span>
                <AlertTriangle
                  className={`w-4 h-4 ${errorCount > 0 ? "text-crimson-ink" : "text-muted-stone"}`}
                  aria-hidden="true"
                />
              </div>
              <p className="text-[20px] font-semibold tabular-nums">
                {errorCount} {t("lượt", "runs")}
              </p>
              <p
                className={`text-[13px] ${
                  errorCount > 0 ? "text-crimson-ink/90" : "text-muted-stone"
                }`}
              >
                {errorCount === 0
                  ? t("Không có lỗi bất thường", "No unexpected errors")
                  : t("Kiểm tra nhật ký bên dưới", "Check execution log below")}
              </p>
            </div>

            <div className="rounded-xl border border-aged-stone bg-white/75 p-4 space-y-1">
              <div className="flex items-center justify-between text-sm text-muted-stone">
                <span>{t("Độ trễ trung bình / P95", "Avg / P95 Latency")}</span>
                <Activity className="w-4 h-4 text-slate-ink" aria-hidden="true" />
              </div>
              <p className="text-[20px] font-semibold text-iron-ink tabular-nums">
                {Math.round(summary?.avg_latency_ms ?? 0)} ms
              </p>
              <p className="text-[13px] text-muted-stone tabular-nums">
                P95: {Math.round(summary?.p95_latency_ms ?? summary?.avg_latency_ms ?? 0)} ms ·{" "}
                {t("Tổng", "Total")} {totalTraces} {t("lượt", "runs")}
              </p>
            </div>

            <div className="rounded-xl border border-aged-stone bg-white/75 p-4 space-y-1">
              <div className="flex items-center justify-between text-sm text-muted-stone">
                <span>{t("Chi phí dự kiến", "Projected Cost")}</span>
                <TrendingUp className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
              </div>
              <p className="text-[20px] font-semibold text-iron-ink tabular-nums">
                {formatUsd(projected)}
              </p>
              <p className="text-[13px] text-muted-stone">
                {projected <= budget
                  ? t("Trong ngưỡng ngân sách mục tiêu", "Within target monthly budget")
                  : t("Đang vượt mức ngân sách mục tiêu", "Exceeding target monthly budget")}
              </p>
            </div>
          </div>
        )}
      </header>

      {(summaryQuery.isError || surfacesQuery.isError || tracesQuery.isError) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : surfacesQuery.error instanceof Error
                ? surfacesQuery.error.message
                : tracesQuery.error instanceof Error
                  ? tracesQuery.error.message
                  : t("Không tải được dữ liệu giám sát.", "Could not load monitoring telemetry.")}
          </span>
        </div>
      )}

      {/* Middle Section: Toggleable Master-Detail AI Surfaces Overview */}
      <section
        aria-label={t("Các vùng dùng AI trong hệ thống", "System AI Surfaces")}
        className="codex-card p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-slate-ink shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
                {t("Các vùng dùng AI trong hệ thống", "System AI Surfaces")}
              </h2>
              <p className="text-[13px] text-muted-stone">
                {t(
                  "Chọn một vùng ở cột trái để xem chi tiết hiệu suất và nguồn mô hình.",
                  "Select a surface on the left to inspect performance metrics and model routing."
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSurfacesExpanded((prev) => !prev)}
            aria-expanded={surfacesExpanded}
            className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink transition cursor-pointer shrink-0"
          >
            <span>
              {surfacesExpanded ? t("Thu gọn", "Collapse") : t("Mở chi tiết", "Expand details")}
            </span>
            {surfacesExpanded ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {surfacesExpanded &&
          (surfacesQuery.isLoading ? (
            <div className="h-64 rounded-xl bg-parchment/60 animate-pulse border border-aged-stone" />
          ) : surfaces.length === 0 ? (
            <p className="text-sm text-muted-stone">
              {t(
                "Chưa có dữ liệu trạng thái các vùng AI trong tháng này.",
                "No AI surface telemetry recorded for this month yet."
              )}
            </p>
          ) : (
            <div className="rounded-xl border border-aged-stone bg-vellum/45 overflow-hidden grid grid-cols-1 md:grid-cols-[270px_1fr] divide-y md:divide-y-0 md:divide-x divide-aged-stone">
              {/* Left Column: Slim Master Surface List */}
              <div
                role="listbox"
                aria-label={t("Danh sách các vùng dùng AI", "AI surface list")}
                className="min-w-0 divide-y divide-aged-stone/70 bg-ivory/80"
              >
                {surfaces.map((surface) => {
                  const isSelected = activeSurface?.id === surface.id;
                  const statusMeta =
                    SURFACE_STATUS_META[surface.status] ?? SURFACE_STATUS_META.standby;

                  return (
                    <button
                      key={surface.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => setSelectedSurfaceId(surface.id)}
                      className={`w-full px-4 py-2.5 text-left flex items-start gap-2.5 border-l-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest-moss ${
                        isSelected
                          ? "bg-parchment/90 border-l-forest-moss font-semibold"
                          : "border-l-transparent hover:bg-parchment/50"
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${statusMeta.dotClass}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-iron-ink leading-snug truncate">
                          {formatSurfaceName(surface, locale)}
                        </p>
                        <p className="text-[12px] font-normal text-muted-stone truncate">
                          {surface.provider} · {formatSurfaceModel(surface, locale)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Column: Detail Panel */}
              {activeSurface && activeSurfaceMeta && (
                <div className="min-w-0 p-5 sm:p-6 bg-white/75 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-aged-stone/75 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-serif text-[20px] font-semibold text-iron-ink">
                          {formatSurfaceName(activeSurface, locale)}
                        </h3>
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${activeSurfaceMeta.pillClass}`}
                        >
                          {locale === "en" ? activeSurfaceMeta.labelEn : activeSurfaceMeta.label}
                        </span>
                      </div>
                      <p className="text-[13px] text-muted-stone">
                        {formatSurfaceArea(activeSurface, locale)}
                      </p>
                    </div>

                    {onOpenAgentConfig && (
                      <button
                        type="button"
                        onClick={() => onOpenAgentConfig()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-1.5 text-[13px] font-medium text-iron-ink transition cursor-pointer shrink-0"
                      >
                        <Settings2 className="w-3.5 h-3.5 text-forest-ink" aria-hidden="true" />
                        <span>{t("Mở cấu hình", "Open config")}</span>
                      </button>
                    )}
                  </div>

                  {/* 4 Key Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                    <div className="rounded-xl border border-olive/40 bg-olive-tint/55 px-3.5 py-3 space-y-0.5">
                      <p className="text-[12px] text-olive-ink font-medium">
                        {t("Thành công", "Success")}
                      </p>
                      <p className="text-base font-semibold text-olive-ink">
                        {activeSurfaceSuccessCount} {t("lượt", "runs")} ({activeSurfaceSuccessRatePct}%)
                      </p>
                    </div>

                    <div
                      className={`rounded-xl border px-3.5 py-3 space-y-0.5 ${
                        activeSurface.error_count > 0
                          ? "border-wax-crimson/45 bg-crimson-tint/70 text-crimson-ink"
                          : "border-aged-stone bg-vellum/75 text-iron-ink"
                      }`}
                    >
                      <p
                        className={`text-[12px] font-medium ${
                          activeSurface.error_count > 0 ? "text-crimson-ink" : "text-muted-stone"
                        }`}
                      >
                        {t("Lỗi", "Errors")}
                      </p>
                      <p className="text-base font-semibold">
                        {activeSurface.error_count} {t("lượt", "runs")}
                      </p>
                    </div>

                    <div className="rounded-xl border border-aged-stone bg-vellum/75 px-3.5 py-3 space-y-0.5">
                      <p className="text-[12px] text-muted-stone font-medium">
                        {t("Độ trễ trung bình", "Avg Latency")}
                      </p>
                      <p className="text-base font-semibold text-iron-ink">
                        {Math.round(activeSurface.avg_latency_ms)} ms
                      </p>
                    </div>

                    <div className="rounded-xl border border-aged-stone bg-vellum/75 px-3.5 py-3 space-y-0.5">
                      <p className="text-[12px] text-muted-stone font-medium">
                        {t("Chi phí tháng", "Monthly Cost")}
                      </p>
                      <p className="text-base font-semibold text-iron-ink">
                        {formatUsd(activeSurface.cost_usd)}
                      </p>
                    </div>
                  </div>

                  {/* Model & Failover Summary */}
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-aged-stone/80 bg-vellum/60 px-4 py-3 text-[13px]">
                    <div className="min-w-0">
                      <dt className="text-muted-stone">{t("Nhà cung cấp", "Provider")}</dt>
                      <dd className="font-semibold text-iron-ink mt-0.5 break-words">
                        {activeSurface.provider}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted-stone">{t("Mô hình", "Model")}</dt>
                      <dd className="font-semibold text-iron-ink mt-0.5 break-words">
                        {formatSurfaceModel(activeSurface, locale)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted-stone">
                        {t("Số nguồn dự phòng", "Backup Sources")}
                      </dt>
                      <dd className="font-semibold text-iron-ink mt-0.5 tabular-nums">
                        {activeSurface.backup_count}{" "}
                        {t("nguồn", activeSurface.backup_count === 1 ? "source" : "sources")}
                      </dd>
                    </div>
                  </dl>

                  {/* Operation Notes */}
                  <div className="space-y-1 text-[13px]">
                    <p className="font-medium text-iron-ink">
                      {t("Ghi chú vận hành", "Operational Notes")}
                    </p>
                    <p className="text-muted-stone leading-relaxed">
                      {formatSurfaceNotes(activeSurface.notes, locale)}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}
      </section>

      {/* Collapsible Accordion: 15 Newest Execution Records Per Page */}
      <section className="codex-card overflow-hidden">
        <button
          type="button"
          onClick={() => setHistoryExpanded((prev) => !prev)}
          aria-expanded={historyExpanded}
          className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-parchment/45 transition cursor-pointer"
        >
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
                {t("Lịch sử hoạt động", "Execution History")}
              </h2>
              <span className="rounded-full border border-aged-stone bg-vellum px-2.5 py-0.5 text-[12px] font-medium text-muted-stone tabular-nums">
                {totalRecords} {t("lượt · 15 dòng/trang", "runs · 15/page")}
              </span>
            </div>
            <p className="text-[13px] text-muted-stone">
              {historyExpanded
                ? t(
                    "Hiển thị các lượt gọi AI mới nhất cùng Token vào / ra và chi phí ước tính.",
                    "Showing latest AI calls with input/output tokens and estimated cost."
                  )
                : t(
                    "Nhấn để mở bảng chi tiết 15 lượt gọi mới nhất theo từng trang.",
                    "Click to expand paginated table showing 15 latest runs per page."
                  )}
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-ink shrink-0">
            <span>{historyExpanded ? t("Thu gọn", "Collapse") : t("Mở rộng", "Expand")}</span>
            {historyExpanded ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {historyExpanded && (
          <div className="border-t border-aged-stone/75 px-6 py-5 space-y-4">
            {tracesQuery.isLoading ? (
              <div className="h-44 rounded-xl bg-parchment/50 animate-pulse border border-aged-stone" />
            ) : traces.length === 0 ? (
              <p className="text-sm text-muted-stone">
                {t("Chưa có lượt gọi AI nào được ghi nhận.", "No AI executions recorded yet.")}
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-aged-stone text-[13px] text-muted-stone">
                        <th className="py-2.5 pr-4 font-medium">{t("Thời gian", "Time")}</th>
                        <th className="py-2.5 pr-4 font-medium">{t("Tác vụ", "Task")}</th>
                        <th className="py-2.5 pr-4 font-medium">{t("Mô hình", "Model")}</th>
                        <th className="py-2.5 pr-4 font-medium text-right">
                          {t("Token vào / ra", "Tokens In / Out")}
                        </th>
                        <th className="py-2.5 pr-4 font-medium text-right">
                          {t("Độ trễ", "Latency")}
                        </th>
                        <th className="py-2.5 pr-4 font-medium text-right">
                          {t("Chi phí", "Cost")}
                        </th>
                        <th className="py-2.5 font-medium">{t("Trạng thái", "Status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {traces.map((trace) => {
                        const isErr = trace.status !== "ok";
                        const tokenCell =
                          trace.tokens_in != null && trace.tokens_out != null
                            ? `${trace.tokens_in.toLocaleString()} / ${trace.tokens_out.toLocaleString()}`
                            : "—";

                        return (
                          <tr key={trace.id} className="border-b border-aged-stone/55">
                            <td className="py-2.5 pr-4 text-muted-stone whitespace-nowrap tabular-nums">
                              {formatVnDateTime(trace.created_at, locale)}
                            </td>
                            <td className="py-2.5 pr-4 text-iron-ink whitespace-nowrap">
                              {trace.graph_name} / {trace.node_name}
                            </td>
                            <td className="py-2.5 pr-4 text-muted-stone whitespace-nowrap">
                              {trace.model || trace.provider || "—"}
                            </td>
                            <td className="py-2.5 pr-4 text-right whitespace-nowrap tabular-nums text-iron-ink">
                              {tokenCell}
                            </td>
                            <td className="py-2.5 pr-4 text-right whitespace-nowrap tabular-nums text-iron-ink">
                              {trace.latency_ms} ms
                            </td>
                            <td className="py-2.5 pr-4 text-right whitespace-nowrap tabular-nums text-iron-ink">
                              {formatUsd(trace.estimated_cost_usd ?? 0)}
                            </td>
                            <td className="py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[13px] font-medium border ${
                                  isErr
                                    ? "bg-crimson-tint text-crimson-ink border-wax-crimson/45"
                                    : "bg-olive-tint text-olive-ink border-olive/45"
                                }`}
                              >
                                {isErr ? t("Lỗi", "Error") : t("Thành công", "Success")}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-aged-stone/60">
                  <span className="text-[13px] text-muted-stone tabular-nums">
                    {t(
                      `Trang ${currentPage} / ${totalPages} · Tổng ${totalRecords} lượt`,
                      `Page ${currentPage} / ${totalPages} · ${totalRecords} total`
                    )}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1 || tracesQuery.isFetching}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      <span>{t("Trang trước", "Previous")}</span>
                    </button>

                    <button
                      type="button"
                      disabled={currentPage >= totalPages || tracesQuery.isFetching}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span>{t("Trang sau", "Next")}</span>
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
