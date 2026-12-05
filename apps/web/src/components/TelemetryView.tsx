import { Activity, AlertCircle, Coins, Cpu, Gauge } from "lucide-react";
import { useTelemetrySummaryQuery, useTelemetryTracesQuery } from "../api/hooks";
import { currentVnYearMonth, formatUsd, formatVnDateTime } from "../utils/format";

export function TelemetryView() {
  const month = currentVnYearMonth();
  const summaryQuery = useTelemetrySummaryQuery(month, true);
  const tracesQuery = useTelemetryTracesQuery(50, true);

  const summary = summaryQuery.data;
  const traces = tracesQuery.data ?? [];

  const budget = summary?.monthly_budget_usd ?? 5;
  const projected = summary?.projected_monthly_cost_usd ?? summary?.total_cost_usd ?? 0;
  const budgetPct = Math.min(100, Math.round((projected / Math.max(budget, 0.01)) * 100));
  const budgetBarColor =
    budgetPct >= 100
      ? "bg-wax-crimson"
      : budgetPct >= 80
        ? "bg-antique-gold"
        : "bg-verdigris";

  return (
    <div className="space-y-6">
      <header className="pb-5 manuscript-divider border-t-0">
        <h1 className="font-serif text-[26px] leading-tight font-semibold text-iron-ink">
          Thống kê sử dụng &amp; Ngân sách
        </h1>
        <p className="mt-1 text-sm text-muted-stone">
          Theo dõi lượt xử lý AI, tốc độ phản hồi và chi phí ước tính so với hạn mức{" "}
          <span className="font-mono font-medium text-iron-ink">${budget.toFixed(2)}</span>{" "}
          USD/tháng ({month}).
        </p>
      </header>

      {(summaryQuery.isError || tracesQuery.isError) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/35 bg-crimson-tint px-4 py-3 text-sm text-wax-crimson"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : tracesQuery.error instanceof Error
                ? tracesQuery.error.message
                : "Không tải được dữ liệu thống kê."}
          </span>
        </div>
      )}

      {summaryQuery.isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-xl bg-parchment border border-aged-stone" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="ivory-card p-5 space-y-1.5">
            <div className="flex items-center justify-between text-sm text-muted-stone">
              <span>Tổng lượt xử lý AI</span>
              <Activity className="w-4 h-4 text-castle-slate" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl font-semibold text-iron-ink tabular-nums">
              {summary?.total_traces ?? 0}
            </p>
            <p className="text-sm font-mono text-muted-stone tabular-nums">
              Số lượt lỗi: {summary?.error_count ?? 0}
            </p>
          </div>

          <div className="ivory-card p-5 space-y-1.5">
            <div className="flex items-center justify-between text-sm text-muted-stone">
              <span>Độ trễ trung bình</span>
              <Gauge className="w-4 h-4 text-heraldic-teal" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl font-semibold text-iron-ink tabular-nums">
              {Math.round(summary?.avg_latency_ms ?? 0)} ms
            </p>
            <p className="text-sm font-mono text-muted-stone tabular-nums">
              Mức p95: {Math.round(summary?.p95_latency_ms ?? summary?.avg_latency_ms ?? 0)} ms
            </p>
          </div>

          <div className="ivory-card p-5 space-y-1.5">
            <div className="flex items-center justify-between text-sm text-muted-stone">
              <span>Lượng token (Vào / Ra)</span>
              <Cpu className="w-4 h-4 text-castle-slate" aria-hidden="true" />
            </div>
            <p className="font-mono text-lg font-semibold text-iron-ink tabular-nums">
              {(summary?.total_tokens_in ?? 0).toLocaleString()} /{" "}
              {(summary?.total_tokens_out ?? 0).toLocaleString()}
            </p>
            <p className="text-sm text-muted-stone">Tổng tích lũy trong tháng</p>
          </div>

          <div className="ivory-card p-5 space-y-2">
            <div className="flex items-center justify-between text-sm text-muted-stone">
              <span>Chi phí / Hạn mức $5</span>
              <Coins className="w-4 h-4 text-gold-ink" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl font-semibold text-iron-ink tabular-nums">
              {formatUsd(summary?.total_cost_usd)}
            </p>
            <div className="space-y-1.5">
              <div className="w-full h-2 rounded-full bg-parchment overflow-hidden border border-aged-stone">
                <div
                  className={`h-full ${budgetBarColor}`}
                  style={{ width: `${budgetPct}%` }}
                  aria-label={`Ước tính chi tiêu đạt ${budgetPct}% hạn mức $${budget.toFixed(2)} mỗi tháng`}
                />
              </div>
              <p className="text-sm font-mono text-muted-stone tabular-nums">
                Dự kiến tháng: {formatUsd(projected)}
              </p>
            </div>
          </div>
        </div>
      )}

      {summary?.by_provider && summary.by_provider.length > 0 && (
        <section className="ivory-card p-5 space-y-3.5">
          <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
            Chi tiết theo mô hình AI
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-aged-stone text-muted-stone">
                  <th className="py-2.5 pr-4 font-medium">Nhà cung cấp</th>
                  <th className="py-2.5 pr-4 font-medium">Mô hình</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Số lượt</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Token Vào/Ra</th>
                  <th className="py-2.5 font-medium text-right">Chi phí (USD)</th>
                </tr>
              </thead>
              <tbody>
                {summary.by_provider.map((row) => (
                  <tr
                    key={`${row.provider}-${row.model}`}
                    className="border-b border-aged-stone/50"
                  >
                    <td className="py-2.5 pr-4 font-mono text-iron-ink">{row.provider}</td>
                    <td className="py-2.5 pr-4 font-mono text-muted-stone">{row.model}</td>
                    <td className="py-2.5 pr-4 font-mono text-right tabular-nums">
                      {row.calls}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-right tabular-nums">
                      {row.tokens_in.toLocaleString()} / {row.tokens_out.toLocaleString()}
                    </td>
                    <td className="py-2.5 font-mono text-right tabular-nums font-medium">
                      {formatUsd(row.cost_usd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="ivory-card p-5 space-y-3.5">
        <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
          Lịch sử hoạt động gần đây
        </h2>
        {tracesQuery.isLoading ? (
          <div className="h-32 rounded-lg bg-parchment animate-pulse border border-aged-stone" />
        ) : traces.length === 0 ? (
          <p className="text-sm text-muted-stone">
            Chưa có lượt gọi AI nào được ghi nhận trong tháng này.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-aged-stone text-muted-stone">
                  <th className="py-2.5 pr-4 font-medium">Thời gian</th>
                  <th className="py-2.5 pr-4 font-medium">Luồng xử lý</th>
                  <th className="py-2.5 pr-4 font-medium">Mẫu hướng dẫn</th>
                  <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Độ trễ</th>
                  <th className="py-2.5 font-medium text-right">Mã tham chiếu</th>
                </tr>
              </thead>
              <tbody>
                {traces.map((t) => {
                  const isErr = t.status !== "ok";
                  return (
                    <tr key={t.id} className="border-b border-aged-stone/50">
                      <td className="py-2.5 pr-4 font-mono text-muted-stone whitespace-nowrap tabular-nums">
                        {formatVnDateTime(t.created_at)}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-iron-ink whitespace-nowrap">
                        {t.graph_name} / {t.node_name}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-muted-stone whitespace-nowrap">
                        {t.prompt_name ? `${t.prompt_name}@${t.prompt_version ?? "v1"}` : "—"}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span
                          className={`inline-block rounded px-2 py-0.5 font-medium text-sm ${
                            isErr
                              ? "bg-crimson-tint text-wax-crimson border border-wax-crimson/35"
                              : "bg-verdigris-tint text-verdigris border border-verdigris/30"
                          }`}
                        >
                          {isErr ? "Lỗi" : "Thành công"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-right whitespace-nowrap tabular-nums">
                        {t.latency_ms} ms
                      </td>
                      <td className="py-2.5 font-mono text-right text-muted-stone whitespace-nowrap">
                        {t.trace_id.slice(0, 12)}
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
