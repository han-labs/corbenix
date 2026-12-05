import { Radar, Shield } from "lucide-react";
import type { WatcherSessionSummary } from "../types/corbenix";
import { formatVnDateTime } from "../utils/format";

interface WatchdogZoneProps {
  mode: string;
  sessions: WatcherSessionSummary[];
}

export function WatchdogZone({ mode, sessions }: WatchdogZoneProps) {
  const isStandby = mode === "phase2_standby" || sessions.length === 0;

  return (
    <section
      aria-labelledby="zone-watchdog-heading"
      className="bg-ivory border border-aged-stone rounded-xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-parchment border border-aged-stone text-castle-slate shrink-0">
            <Radar className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="zone-watchdog-heading"
              className="font-serif text-base font-semibold text-iron-ink leading-snug"
            >
              Watchdog Tower
            </h2>
            <p className="text-xs text-muted-stone">Async Agent Monitor</p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full border border-aged-stone bg-parchment px-2.5 py-0.5 text-[11px] font-medium text-castle-slate shrink-0">
          <Shield className="w-3 h-3" aria-hidden="true" />
          <span>{isStandby ? "Phase 2 Standby" : `${sessions.length} Active`}</span>
        </span>
      </div>

      {isStandby ? (
        <div className="rounded-lg bg-parchment/70 border border-aged-stone/80 px-3 py-2.5 text-xs text-muted-stone leading-relaxed">
          Windows Codex &amp; Antigravity desktop hooks activate in Phase 2. No live daemon
          sessions are simulated here.
        </div>
      ) : (
        <ul className="space-y-2">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="rounded-lg bg-parchment/70 border border-aged-stone px-3 py-2 text-xs flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="font-medium text-iron-ink truncate">
                  {session.tool_name} · {session.project_name ?? session.session_key}
                </p>
                {session.summary && (
                  <p className="text-muted-stone truncate">{session.summary}</p>
                )}
              </div>
              <div className="text-right shrink-0">
                <span className="inline-block rounded px-1.5 py-0.5 font-mono text-[11px] bg-ivory border border-aged-stone text-iron-ink">
                  {session.status}
                </span>
                <p className="text-[10px] font-mono text-muted-stone mt-0.5">
                  {formatVnDateTime(session.last_heartbeat_at)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
