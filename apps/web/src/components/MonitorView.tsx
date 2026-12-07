import { useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Cpu,
  Settings2,
  Terminal,
  TrendingUp,
  X,
} from "lucide-react";
import {
  useAiSurfacesQuery,
  useTelemetrySummaryQuery,
  useTelemetryTracesPagedQuery,
} from "../api/hooks";
import type {
  AiSurfaceStatus,
  WatchdogConnectionState,
  WatcherSessionSummary,
} from "../types/corbenix";
import { currentVnYearMonth, formatUsd, formatVnDateTime } from "../utils/format";
import { WatcherStatusBadge } from "./WatcherStatusBadge";

const PAGE_SIZE = 15;

const SURFACE_STATUS_META: Record<
  AiSurfaceStatus,
  { label: string; pillClass: string }
> = {
  active: {
    label: "Đang dùng",
    pillClass: "border-olive/45 bg-olive-tint text-olive-ink",
  },
  standby: {
    label: "Chờ sẵn",
    pillClass: "border-ochre/45 bg-ochre-tint text-ochre-ink",
  },
  disabled: {
    label: "Đang tắt",
    pillClass: "border-aged-stone bg-parchment text-muted-stone",
  },
  error: {
    label: "Có lỗi",
    pillClass: "border-wax-crimson/45 bg-crimson-tint text-crimson-ink",
  },
};

const WATCHER_CONNECTION_META: Record<
  WatchdogConnectionState,
  { label: string; dotClass: string; pillClass: string }
> = {
  connected: {
    label: "Kết nối trực tiếp",
    dotClass: "bg-olive-ink",
    pillClass: "border-olive/45 bg-olive-tint text-olive-ink",
  },
  reconnecting: {
    label: "Đang kết nối lại",
    dotClass: "bg-ochre-ink",
    pillClass: "border-ochre/45 bg-ochre-tint text-ochre-ink",
  },
  connecting: {
    label: "Đang kết nối",
    dotClass: "bg-slate-ink",
    pillClass: "border-slate-ink/35 bg-slate-tint text-slate-ink",
  },
  disconnected: {
    label: "Chờ kết nối",
    dotClass: "bg-muted-stone",
    pillClass: "border-aged-stone bg-vellum text-muted-stone",
  },
};

interface MonitorViewProps {
  onOpenAgentConfig?: () => void;
  watcherSessions?: WatcherSessionSummary[];
  watcherConnectionState?: WatchdogConnectionState;
  dismissingSessionKey?: string | null;
  onDismissWatcherSession?: (sessionKey: string) => void;
}

export function MonitorView({
  onOpenAgentConfig,
  watcherSessions = [],
  watcherConnectionState = "disconnected",
  dismissingSessionKey = null,
  onDismissWatcherSession,
}: MonitorViewProps) {
  const month = currentVnYearMonth();
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [expandedSurfaceId, setExpandedSurfaceId] = useState<string | null>(null);
  const [watcherExpanded, setWatcherExpanded] = useState(true);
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
  const errorCount = summary?.error_count ?? 0;
  const budgetPct = Math.min(100, Math.round((projected / Math.max(budget, 0.01)) * 100));
  const budgetBarColor =
    budgetPct >= 100
      ? "bg-wax-crimson"
      : budgetPct >= 80
        ? "bg-ochre"
        : "bg-olive-ink";

  const hasAlerts = errorCount > 0 || projected > budget;

  return (
    <div className="space-y-5">
      {/* Compact Toggleable Summary Header */}
      <header className="codex-card px-6 py-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
              Giám sát
            </h1>
            <p className="text-sm text-muted-stone tabular-nums">
              Tổng quan chi phí tháng {month} so với ngân sách và cảnh báo vận hành.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSummaryExpanded((prev) => !prev)}
            aria-expanded={summaryExpanded}
            className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink transition cursor-pointer"
          >
            <span>{summaryExpanded ? "Thu gọn chỉ số" : "Chi tiết chỉ số"}</span>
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
            <div className="flex items-center gap-3 min-w-[240px] flex-1">
              <Coins className="w-5 h-5 text-ochre-ink shrink-0" aria-hidden="true" />
              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-iron-ink">
                    Chi phí tháng này vs Ngân sách
                  </span>
                  <span className="text-base font-semibold text-iron-ink tabular-nums">
                    {formatUsd(actualCost)}
                    <span className="text-sm font-normal text-muted-stone">
                      {" "}
                      / ${budget.toFixed(2)} ({budgetPct}% dự kiến)
                    </span>
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-parchment overflow-hidden border border-aged-stone">
                  <div
                    className={`h-full ${budgetBarColor}`}
                    style={{ width: `${budgetPct}%` }}
                    aria-label={`Ước tính đạt ${budgetPct}% ngân sách $${budget.toFixed(2)}`}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {hasAlerts ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-wax-crimson/45 bg-crimson-tint px-3 py-1 text-[13px] font-medium text-crimson-ink tabular-nums">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {errorCount > 0 ? `${errorCount} lượt lỗi` : "Vượt ngưỡng ngân sách dự kiến"}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-olive/45 bg-olive-tint px-3 py-1 text-[13px] font-medium text-olive-ink tabular-nums">
                  <Activity className="w-4 h-4" aria-hidden="true" />
                  <span>Ổn định · 0 lỗi bất thường</span>
                </span>
              )}
            </div>
          </div>
        )}

        {summaryExpanded && !summaryQuery.isLoading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div className="rounded-xl border border-aged-stone bg-white/75 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-sm text-muted-stone">
                <span>Dự kiến cả tháng</span>
                <TrendingUp className="w-4 h-4 text-slate-ink" aria-hidden="true" />
              </div>
              <p className="text-[20px] font-semibold text-iron-ink tabular-nums">
                {formatUsd(projected)}
              </p>
              <p className="text-[13px] text-muted-stone">
                {projected <= budget
                  ? "Trong ngưỡng ngân sách mục tiêu"
                  : "Đang vượt mức ngân sách mục tiêu"}
              </p>
            </div>

            <div className="rounded-xl border border-aged-stone bg-white/75 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-sm text-muted-stone">
                <span>Số lượt gọi &amp; Độ trễ trung bình</span>
                <Activity className="w-4 h-4 text-olive-ink" aria-hidden="true" />
              </div>
              <p className="text-[20px] font-semibold text-iron-ink tabular-nums">
                {summary?.total_traces ?? 0} lượt · {Math.round(summary?.avg_latency_ms ?? 0)} ms
              </p>
              <p className="text-[13px] text-muted-stone tabular-nums">
                Mức p95: {Math.round(summary?.p95_latency_ms ?? summary?.avg_latency_ms ?? 0)} ms
                {errorCount > 0 ? ` · Lỗi: ${errorCount}` : ""}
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
                  : "Không tải được dữ liệu giám sát."}
          </span>
        </div>
      )}

      {/* Middle Section: Clickable AI Surfaces Overview */}
      <section aria-label="Các vùng dùng AI trong hệ thống" className="codex-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-slate-ink" aria-hidden="true" />
            <div>
              <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
                Các vùng dùng AI trong hệ thống
              </h2>
              <p className="text-[13px] text-muted-stone">
                Bấm từng vùng để xem chi tiết lượt gọi, độ trễ, chi phí hoặc mở cấu hình nhanh.
              </p>
            </div>
          </div>
        </div>

        {surfacesQuery.isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-24 rounded-xl bg-parchment/60 border border-aged-stone" />
            ))}
          </div>
        ) : surfaces.length === 0 ? (
          <p className="text-sm text-muted-stone">
            Chưa có dữ liệu trạng thái các vùng AI trong tháng này.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
            {surfaces.map((surface) => {
              const isExpanded = expandedSurfaceId === surface.id;
              const statusMeta = SURFACE_STATUS_META[surface.status] ?? SURFACE_STATUS_META.standby;

              return (
                <div
                  key={surface.id}
                  className={`rounded-xl border transition-colors ${
                    isExpanded
                      ? "border-forest-moss/65 bg-white/95 shadow-codex"
                      : "border-aged-stone bg-vellum/75 hover:bg-white/90"
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedSurfaceId((prev) => (prev === surface.id ? null : surface.id))
                    }
                    className="w-full p-4 text-left space-y-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss rounded-xl"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-iron-ink leading-snug">
                          {surface.name}
                        </p>
                        <p className="text-[12px] text-muted-stone truncate">
                          {surface.provider} / {surface.model}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${statusMeta.pillClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-muted-stone" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-muted-stone" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-aged-stone/70 space-y-3 text-[13px]">
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 tabular-nums">
                        <div>
                          <dt className="text-muted-stone">Khu vực</dt>
                          <dd className="font-medium text-iron-ink">{surface.area_label}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-stone">Lượt gọi tháng</dt>
                          <dd className="font-medium text-iron-ink">{surface.calls_this_month}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-stone">Độ trễ TB</dt>
                          <dd className="font-medium text-iron-ink">
                            {Math.round(surface.avg_latency_ms)} ms
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-stone">Chi phí</dt>
                          <dd className="font-medium text-iron-ink">
                            {formatUsd(surface.cost_usd)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-stone">Lỗi / Dự phòng</dt>
                          <dd className="font-medium text-iron-ink">
                            {surface.error_count} lỗi · {surface.backup_count} dự phòng
                          </dd>
                        </div>
                      </dl>

                      {surface.notes && (
                        <p className="text-[13px] text-muted-stone leading-relaxed">
                          {surface.notes}
                        </p>
                      )}

                      {onOpenAgentConfig && (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenAgentConfig();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-[13px] font-medium text-iron-ink cursor-pointer"
                          >
                            <Settings2 className="w-3.5 h-3.5 text-forest-ink" aria-hidden="true" />
                            <span>Cấu hình</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible Live Local Coding Agent Sessions */}
      <section aria-label="Phiên tác tử cục bộ trực tiếp" className="codex-card overflow-hidden">
        <button
          type="button"
          onClick={() => setWatcherExpanded((prev) => !prev)}
          aria-expanded={watcherExpanded}
          className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-parchment/45 transition cursor-pointer"
        >
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Terminal className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
              <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
                Phiên tác tử cục bộ (Trực tiếp)
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${WATCHER_CONNECTION_META[watcherConnectionState].pillClass}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${WATCHER_CONNECTION_META[watcherConnectionState].dotClass}`}
                  aria-hidden="true"
                />
                <span>{WATCHER_CONNECTION_META[watcherConnectionState].label}</span>
              </span>
              <span className="rounded-full border border-aged-stone bg-vellum px-2.5 py-0.5 text-[12px] font-medium text-muted-stone tabular-nums">
                {watcherSessions.length} phiên
              </span>
            </div>
            <p className="text-[13px] text-muted-stone">
              Theo dõi trạng thái tức thì từ Codex và Antigravity chạy trên máy cá nhân.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-forest-ink">
            <span>{watcherExpanded ? "Thu gọn" : "Mở chi tiết"}</span>
            {watcherExpanded ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {watcherExpanded && (
          <div className="border-t border-aged-stone/70">
            {watcherSessions.length === 0 ? (
              <p className="px-6 py-5 text-sm text-muted-stone">
                Chưa có phiên Codex hoặc Antigravity nào đang chạy trên máy.
              </p>
            ) : (
              <div className="divide-y divide-aged-stone/70">
                {watcherSessions.map((session) => {
                  const isDismissing = dismissingSessionKey === session.session_key;
                  return (
                    <div
                      key={session.session_key}
                      className="px-6 py-3.5 flex flex-wrap items-start justify-between gap-3 bg-ivory/75"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <WatcherStatusBadge status={session.status} />
                          <span className="text-sm font-semibold text-iron-ink">
                            {session.tool_name}
                          </span>
                          {session.project_name && (
                            <span className="rounded-md border border-aged-stone bg-vellum px-2 py-0.5 text-[12px] text-muted-stone">
                              {session.project_name}
                            </span>
                          )}
                          <span className="text-[12px] text-muted-stone tabular-nums">
                            Cập nhật: {formatVnDateTime(session.last_heartbeat_at)}
                          </span>
                        </div>
                        {session.summary && (
                          <p className="text-[13px] text-iron-ink/90 leading-relaxed">
                            {session.summary}
                          </p>
                        )}
                      </div>

                      {onDismissWatcherSession && (
                        <button
                          type="button"
                          disabled={isDismissing}
                          onClick={() => onDismissWatcherSession(session.session_key)}
                          className="inline-flex items-center gap-1 rounded-lg border border-aged-stone bg-vellum hover:bg-crimson-tint hover:text-crimson-ink px-2.5 py-1 text-[12px] font-medium text-iron-ink transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isDismissing ? "Đang xóa..." : "Xóa"}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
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
                Lịch sử hoạt động
              </h2>
              <span className="rounded-full border border-aged-stone bg-vellum px-2.5 py-0.5 text-[12px] font-medium text-muted-stone tabular-nums">
                {totalRecords} lượt · 15 dòng/trang
              </span>
            </div>
            <p className="text-[13px] text-muted-stone">
              {historyExpanded
                ? "Hiển thị các lượt gọi AI mới nhất cùng Token vào / ra và chi phí ước tính."
                : "Nhấn để mở bảng chi tiết 15 lượt gọi mới nhất theo từng trang."}
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-ink shrink-0">
            <span>{historyExpanded ? "Thu gọn" : "Mở rộng"}</span>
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
                Chưa có lượt gọi AI nào được ghi nhận.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-aged-stone text-[13px] text-muted-stone">
                        <th className="py-2.5 pr-4 font-medium">Thời gian</th>
                        <th className="py-2.5 pr-4 font-medium">Tác vụ</th>
                        <th className="py-2.5 pr-4 font-medium">Mô hình</th>
                        <th className="py-2.5 pr-4 font-medium text-right">Token vào / ra</th>
                        <th className="py-2.5 pr-4 font-medium text-right">Độ trễ</th>
                        <th className="py-2.5 pr-4 font-medium text-right">Chi phí</th>
                        <th className="py-2.5 font-medium">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {traces.map((t) => {
                        const isErr = t.status !== "ok";
                        const tokenCell =
                          t.tokens_in != null && t.tokens_out != null
                            ? `${t.tokens_in.toLocaleString()} / ${t.tokens_out.toLocaleString()}`
                            : "—";

                        return (
                          <tr key={t.id} className="border-b border-aged-stone/55">
                            <td className="py-2.5 pr-4 text-muted-stone whitespace-nowrap tabular-nums">
                              {formatVnDateTime(t.created_at)}
                            </td>
                            <td className="py-2.5 pr-4 text-iron-ink whitespace-nowrap">
                              {t.graph_name} / {t.node_name}
                            </td>
                            <td className="py-2.5 pr-4 text-muted-stone whitespace-nowrap">
                              {t.model || t.provider || "—"}
                            </td>
                            <td className="py-2.5 pr-4 text-right whitespace-nowrap tabular-nums text-iron-ink">
                              {tokenCell}
                            </td>
                            <td className="py-2.5 pr-4 text-right whitespace-nowrap tabular-nums text-iron-ink">
                              {t.latency_ms} ms
                            </td>
                            <td className="py-2.5 pr-4 text-right whitespace-nowrap tabular-nums text-iron-ink">
                              {formatUsd(t.estimated_cost_usd ?? 0)}
                            </td>
                            <td className="py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[13px] font-medium border ${
                                  isErr
                                    ? "bg-crimson-tint text-crimson-ink border-wax-crimson/45"
                                    : "bg-olive-tint text-olive-ink border-olive/45"
                                }`}
                              >
                                {isErr ? "Lỗi" : "Thành công"}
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
                    Trang {currentPage} / {totalPages} · Tổng {totalRecords} lượt
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1 || tracesQuery.isFetching}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      <span>Trang trước</span>
                    </button>

                    <button
                      type="button"
                      disabled={currentPage >= totalPages || tracesQuery.isFetching}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span>Trang sau</span>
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
