import { Activity, AlertCircle, Coins, TrendingUp } from "lucide-react";
import { useTelemetrySummaryQuery, useTelemetryTracesQuery } from "../api/hooks";
import { currentVnYearMonth, formatUsd, formatVnDateTime } from "../utils/format";

export function MonitorView() {
  const month = currentVnYearMonth();
  const summaryQuery = useTelemetrySummaryQuery(month, true);
  const tracesQuery = useTelemetryTracesQuery(50, true);

  const summary = summaryQuery.data;
  const traces = tracesQuery.data ?? [];

  const budget = summary?.monthly_budget_usd ?? 5;
  const actualCost = summary?.total_cost_usd ?? 0;
  const projected = summary?.projected_monthly_cost_usd ?? actualCost;
  const budgetPct = Math.min(100, Math.round((projected / Math.max(budget, 0.01)) * 100));
  const budgetBarColor =
    budgetPct >= 100
      ? "bg-wax-crimson"
      : budgetPct >= 80
        ? "bg-ochre"
        : "bg-olive-ink";

  return (
    <div className="space-y-6">
      <header className="codex-card px-6 py-5">
        <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
          Giám sát
        </h1>
        <p className="mt-1 text-sm text-muted-stone tabular-nums">
          Theo dõi chi phí sử dụng, dự kiến cả tháng so với hạn mức ${budget.toFixed(2)} USD ({month}) và từng lượt gọi AI.
        </p>
      </header>

      {(summaryQuery.isError || tracesQuery.isError) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : tracesQuery.error instanceof Error
                ? tracesQuery.error.message
                : "Không tải được dữ liệu giám sát."}
          </span>
        </div>
      )}

      {/* Exactly 3 Clean Streamlined KPI Cards (NO total token sum card per PO!) */}
      {summaryQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 codex-card" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="codex-card p-5 space-y-2.5">
            <div className="flex items-center justify-between text-sm text-muted-stone">
              <span>Chi phí tháng này vs Ngân sách</span>
              <Coins className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-[22px] font-semibold text-iron-ink">
                {formatUsd(actualCost)}
              </span>
              <span className="text-sm text-muted-stone">/ ${budget.toFixed(2)}</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-vellum overflow-hidden border border-aged-stone">
              <div
                className={`h-full ${budgetBarColor}`}
                style={{ width: `${budgetPct}%` }}
                aria-label={`Ước tính đạt ${budgetPct}% ngân sách $${budget.toFixed(2)}`}
              />
            </div>
          </div>

          <div className="codex-card p-5 space-y-2.5">
            <div className="flex items-center justify-between text-sm text-muted-stone">
              <span>Dự kiến cả tháng</span>
              <TrendingUp className="w-4 h-4 text-slate-ink" aria-hidden="true" />
            </div>
            <p className="text-[22px] font-semibold text-iron-ink tabular-nums">
              {formatUsd(projected)}
            </p>
            <p className="text-[13px] text-muted-stone tabular-nums">
              {projected <= budget
                ? "Trong ngưỡng ngân sách an toàn"
                : "Đang vượt mức ngân sách mục tiêu"}
            </p>
          </div>

          <div className="codex-card p-5 space-y-2.5">
            <div className="flex items-center justify-between text-sm text-muted-stone">
              <span>Số lượt gọi &amp; Độ trễ trung bình</span>
              <Activity className="w-4 h-4 text-olive-ink" aria-hidden="true" />
            </div>
            <p className="text-[22px] font-semibold text-iron-ink tabular-nums">
              {summary?.total_traces ?? 0} lượt · {Math.round(summary?.avg_latency_ms ?? 0)} ms
            </p>
            <p className="text-[13px] text-muted-stone tabular-nums">
              Mức p95: {Math.round(summary?.p95_latency_ms ?? summary?.avg_latency_ms ?? 0)} ms
              {(summary?.error_count ?? 0) > 0 ? ` · Lỗi: ${summary?.error_count}` : ""}
            </p>
          </div>
        </div>
      )}

      {/* Per-Record Usage History Table */}
      <section className="codex-card p-5 sm:p-6 space-y-3.5">
        <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
          Lịch sử chi tiết từng lượt gọi
        </h2>

        {tracesQuery.isLoading ? (
          <div className="h-36 rounded-xl bg-parchment/50 animate-pulse border border-aged-stone" />
        ) : traces.length === 0 ? (
          <p className="text-sm text-muted-stone">
            Chưa có lượt gọi AI nào được ghi nhận trong tháng này.
          </p>
        ) : (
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
        )}
      </section>
    </div>
  );
}
