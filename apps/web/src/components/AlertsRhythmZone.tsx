import { AlertTriangle, CheckCircle2, Hourglass, Sun } from "lucide-react";
import type { DashboardResponse, TaskSummary } from "../types/corbenix";

interface AlertsRhythmZoneProps {
  alerts: DashboardResponse["alerts"];
  onOpenRhythmPreview: () => void;
  onEditTask: (task: TaskSummary) => void;
}

export function AlertsRhythmZone({
  alerts,
  onOpenRhythmPreview,
  onEditTask,
}: AlertsRhythmZoneProps) {
  const hasOverload = alerts.overload_days.length > 0;
  const hasStale = alerts.stale_tasks.length > 0;

  return (
    <section
      aria-labelledby="zone-alerts-heading"
      className="bg-ivory border border-aged-stone rounded-xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="zone-alerts-heading"
            className="font-serif text-base font-semibold text-iron-ink leading-snug"
          >
            Alerts &amp; Daily Rhythm
          </h2>
          <p className="text-xs text-muted-stone">
            Deterministic SQL overload (&ge;3/day) &amp; stale (&gt;5d) telemetry
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenRhythmPreview}
          className="inline-flex items-center gap-1.5 rounded-lg border border-aged-stone bg-parchment px-3 py-1.5 text-xs font-medium text-iron-ink transition-colors duration-150 hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
        >
          <Sun className="w-3.5 h-3.5 text-burnished-gold" aria-hidden="true" />
          <span>Briefing Preview</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-lg bg-parchment/70 border border-aged-stone px-3 py-2">
          <p className="text-[11px] uppercase tracking-wider text-muted-stone">Open Total</p>
          <p className="font-mono text-lg font-semibold text-iron-ink tabular-nums">
            {alerts.open_total}
          </p>
        </div>
        <div className="rounded-lg bg-verdigris-tint/70 border border-verdigris/30 px-3 py-2">
          <p className="text-[11px] uppercase tracking-wider text-verdigris">Done Today</p>
          <p className="font-mono text-lg font-semibold text-verdigris tabular-nums">
            {alerts.completed_today}
          </p>
        </div>
        <div
          className={`rounded-lg border px-3 py-2 ${
            hasOverload
              ? "bg-crimson-tint border-wax-crimson/35"
              : "bg-parchment/70 border-aged-stone"
          }`}
        >
          <p
            className={`text-[11px] uppercase tracking-wider ${
              hasOverload ? "text-wax-crimson" : "text-muted-stone"
            }`}
          >
            Overload Days
          </p>
          <p
            className={`font-mono text-lg font-semibold tabular-nums ${
              hasOverload ? "text-wax-crimson" : "text-iron-ink"
            }`}
          >
            {alerts.overload_days.length}
          </p>
        </div>
        <div
          className={`rounded-lg border px-3 py-2 ${
            hasStale
              ? "bg-gold-tint border-burnished-gold/35"
              : "bg-parchment/70 border-aged-stone"
          }`}
        >
          <p
            className={`text-[11px] uppercase tracking-wider ${
              hasStale ? "text-burnished-gold" : "text-muted-stone"
            }`}
          >
            Stale &gt;5d
          </p>
          <p
            className={`font-mono text-lg font-semibold tabular-nums ${
              hasStale ? "text-burnished-gold" : "text-iron-ink"
            }`}
          >
            {alerts.stale_tasks.length}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {!hasOverload && !hasStale && (
          <div className="flex items-center gap-2 rounded-lg border border-verdigris/30 bg-verdigris-tint px-3 py-2 text-xs text-verdigris">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Schedule balanced — zero overload days and zero stale tasks.</span>
          </div>
        )}

        {hasOverload && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3 py-2 text-xs text-wax-crimson"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <span className="font-semibold">Deadline Overload: </span>
              {alerts.overload_days.map((d, idx) => (
                <span key={d.date} className="font-mono">
                  {idx > 0 ? ", " : ""}
                  {d.date} ({d.task_count} due)
                </span>
              ))}
            </div>
          </div>
        )}

        {hasStale && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-burnished-gold/35 bg-gold-tint px-3 py-2 text-xs text-burnished-gold"
          >
            <Hourglass className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="font-semibold">Untouched &gt;5 days:</span>
              {alerts.stale_tasks.slice(0, 3).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onEditTask(t)}
                  className="underline decoration-burnished-gold/60 hover:decoration-burnished-gold font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-1"
                >
                  {t.title}
                </button>
              ))}
              {alerts.stale_tasks.length > 3 && (
                <span className="font-mono">+{alerts.stale_tasks.length - 3} more</span>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
