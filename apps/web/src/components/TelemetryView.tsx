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
        ? "bg-burnished-gold"
        : "bg-verdigris";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold text-iron-ink">
            Agent Telemetry &amp; Budget Ledger
          </h2>
          <p className="text-xs text-muted-stone">
            OTel-compatible traces, prompt versions, latency, and USD cost vs{" "}
            <span className="font-mono">${budget.toFixed(2)}</span> monthly target ({month})
          </p>
        </div>
      </div>

      {(summaryQuery.isError || tracesQuery.isError) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-wax-crimson/35 bg-crimson-tint px-4 py-3 text-xs text-wax-crimson"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : tracesQuery.error instanceof Error
                ? tracesQuery.error.message
                : "Failed to load telemetry records."}
          </span>
        </div>
      )}

      {summaryQuery.isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-xl bg-parchment border border-aged-stone" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-ivory border border-aged-stone rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-stone">
              <span>Total Traces</span>
              <Activity className="w-4 h-4 text-castle-slate" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl font-semibold text-iron-ink tabular-nums">
              {summary?.total_traces ?? 0}
            </p>
            <p className="text-[11px] font-mono text-muted-stone tabular-nums">
              Errors: {summary?.error_count ?? 0}
            </p>
          </div>

          <div className="bg-ivory border border-aged-stone rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-stone">
              <span>Avg Latency</span>
              <Gauge className="w-4 h-4 text-heraldic-teal" aria-hidden="true" />
            </div>
            <p className="font-mono text-2xl font-semibold text-iron-ink tabular-nums">
              {Math.round(summary?.avg_latency_ms ?? 0)} ms
            </p>
            <p className="text-[11px] font-mono text-muted-stone tabular-nums">
              p95: {Math.round(summary?.p95_latency_ms ?? summary?.avg_latency_ms ?? 0)} ms
            </p>
          </div>

          <div className="bg-ivory border border-aged-stone rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-stone">
              <span>Tokens (In / Out)</span>
              <Cpu className="w-4 h-4 text-castle-slate" aria-hidden="true" />
            </div>
            <p className="font-mono text-lg font-semibold text-iron-ink tabular-nums">
              {(summary?.total_tokens_in ?? 0).toLocaleString()} /{" "}
              {(summary?.total_tokens_out ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-stone">Month-to-date volume</p>
          </div>

          <div className="bg-ivory border border-aged-stone rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-stone">
              <span>Monthly Cost / Budget</span>
              <Coins className="w-4 h-4 text-burnished-gold" aria-hidden="true" />
            </div>
            <p className="font-mono text-lg font-semibold text-iron-ink tabular-nums">
              {formatUsd(summary?.total_cost_usd)} · est {formatUsd(projected)}
            </p>
            <div className="w-full h-2 rounded-full bg-parchment overflow-hidden border border-aged-stone">
              <div
                className={`h-full ${budgetBarColor}`}
                style={{ width: `${budgetPct}%` }}
                aria-label={`Projected spend ${budgetPct}% of $${budget.toFixed(2)} monthly budget`}
              />
            </div>
          </div>
        </div>
      )}

      {summary?.by_provider && summary.by_provider.length > 0 && (
        <div className="bg-ivory border border-aged-stone rounded-xl p-4 sm:p-5 space-y-3">
          <h3 className="font-serif text-base font-semibold text-iron-ink">
            Provider &amp; Model Cost Breakdown
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-aged-stone text-muted-stone">
                  <th className="py-2 pr-3 font-medium">Provider</th>
                  <th className="py-2 pr-3 font-medium">Model</th>
                  <th className="py-2 pr-3 font-medium text-right">Calls</th>
                  <th className="py-2 pr-3 font-medium text-right">Tokens In/Out</th>
                  <th className="py-2 font-medium text-right">Cost (USD)</th>
                </tr>
              </thead>
              <tbody>
                {summary.by_provider.map((row) => (
                  <tr key={`${row.provider}-${row.model}`} className="border-b border-aged-stone/50">
                    <td className="py-2 pr-3 font-mono text-iron-ink">{row.provider}</td>
                    <td className="py-2 pr-3 font-mono text-muted-stone">{row.model}</td>
                    <td className="py-2 pr-3 font-mono text-right tabular-nums">{row.calls}</td>
                    <td className="py-2 pr-3 font-mono text-right tabular-nums">
                      {row.tokens_in.toLocaleString()} / {row.tokens_out.toLocaleString()}
                    </td>
                    <td className="py-2 font-mono text-right tabular-nums font-medium">
                      {formatUsd(row.cost_usd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-ivory border border-aged-stone rounded-xl p-4 sm:p-5 space-y-3">
        <h3 className="font-serif text-base font-semibold text-iron-ink">Recent Agent Traces</h3>
        {tracesQuery.isLoading ? (
          <div className="h-32 rounded-lg bg-parchment animate-pulse border border-aged-stone" />
        ) : traces.length === 0 ? (
          <p className="text-xs text-muted-stone">
            No traces recorded yet. Run a quick capture to inspect LangGraph trace spans.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-aged-stone text-muted-stone">
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Graph / Node</th>
                  <th className="py-2 pr-3 font-medium">Prompt Version</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium text-right">Latency</th>
                  <th className="py-2 font-medium text-right">Trace ID</th>
                </tr>
              </thead>
              <tbody>
                {traces.map((t) => {
                  const isErr = t.status !== "ok";
                  return (
                    <tr key={t.id} className="border-b border-aged-stone/50">
                      <td className="py-2 pr-3 font-mono text-muted-stone whitespace-nowrap tabular-nums">
                        {formatVnDateTime(t.created_at)}
                      </td>
                      <td className="py-2 pr-3 font-mono text-iron-ink whitespace-nowrap">
                        {t.graph_name} / {t.node_name}
                      </td>
                      <td className="py-2 pr-3 font-mono text-muted-stone whitespace-nowrap">
                        {t.prompt_name ? `${t.prompt_name}@${t.prompt_version ?? "v1"}` : "—"}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 font-mono text-[11px] ${
                            isErr
                              ? "bg-crimson-tint text-wax-crimson border border-wax-crimson/35"
                              : "bg-verdigris-tint text-verdigris border border-verdigris/30"
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono text-right whitespace-nowrap tabular-nums">
                        {t.latency_ms} ms
                      </td>
                      <td className="py-2 font-mono text-right text-muted-stone whitespace-nowrap">
                        {t.trace_id.slice(0, 12)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
