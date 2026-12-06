import { useCallback, useEffect, useRef, useState } from "react";
import { buildWatchdogWsUrl } from "../api/client";
import type {
  WatchdogConnectionState,
  WatchdogWsMessage,
  WatcherSessionSummary,
} from "../types/corbenix";

interface UseWatchdogWebSocketOptions {
  enabled: boolean;
  token: string;
  initialSessions?: WatcherSessionSummary[];
  initialMode?: string;
}

interface UseWatchdogWebSocketResult {
  sessions: WatcherSessionSummary[];
  mode: string;
  connectionState: WatchdogConnectionState;
  removeLocalSession: (sessionKey: string) => void;
}

const BACKOFF_SCHEDULE_MS = [1000, 2000, 4000, 8000, 15000] as const;
const KEEPALIVE_INTERVAL_MS = 25_000;
const UNAUTHORIZED_CLOSE_CODE = 4401;

function sortSessionsNewestFirst(
  items: WatcherSessionSummary[]
): WatcherSessionSummary[] {
  return [...items].sort((a, b) => {
    const tA = new Date(a.last_heartbeat_at).getTime();
    const tB = new Date(b.last_heartbeat_at).getTime();
    if (tB !== tA) return tB - tA;
    return a.session_key.localeCompare(b.session_key);
  });
}

/** Auto-reconnecting realtime WebSocket subscriber for local coding agent sessions. */
export function useWatchdogWebSocket({
  enabled,
  token,
  initialSessions,
  initialMode = "phase2_standby",
}: UseWatchdogWebSocketOptions): UseWatchdogWebSocketResult {
  const [sessions, setSessions] = useState<WatcherSessionSummary[]>(() =>
    initialSessions ? sortSessionsNewestFirst(initialSessions) : []
  );
  const [mode, setMode] = useState<string>(initialMode);
  const [connectionState, setConnectionState] =
    useState<WatchdogConnectionState>("disconnected");

  const hasLiveSnapshotRef = useRef(false);

  // Sync fallback sessions from REST dashboard until the WebSocket snapshot arrives.
  useEffect(() => {
    if (hasLiveSnapshotRef.current || !initialSessions) return;
    setSessions(sortSessionsNewestFirst(initialSessions));
    setMode(initialSessions.length > 0 ? "active" : initialMode);
  }, [initialSessions, initialMode]);

  const removeLocalSession = useCallback((sessionKey: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.session_key !== sessionKey);
      setMode(next.length > 0 ? "active" : "phase2_standby");
      return next;
    });
  }, []);

  useEffect(() => {
    const trimmedToken = token.trim();
    if (!enabled || !trimmedToken || typeof WebSocket === "undefined") {
      hasLiveSnapshotRef.current = false;
      setConnectionState("disconnected");
      return;
    }

    let cancelled = false;
    let activeSocket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let retryIndex = 0;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const connect = (isRetry: boolean) => {
      if (cancelled) return;
      setConnectionState(isRetry ? "reconnecting" : "connecting");

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildWatchdogWsUrl(trimmedToken));
      } catch {
        setConnectionState("disconnected");
        return;
      }
      activeSocket = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close(1000);
          return;
        }
        retryIndex = 0;
        setConnectionState("connected");

        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
        }
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, KEEPALIVE_INTERVAL_MS);
      };

      ws.onmessage = (event: MessageEvent) => {
        if (cancelled || typeof event.data !== "string") return;
        let msg: WatchdogWsMessage;
        try {
          msg = JSON.parse(event.data) as WatchdogWsMessage;
        } catch {
          return;
        }

        if (msg.type === "snapshot") {
          hasLiveSnapshotRef.current = true;
          const next = sortSessionsNewestFirst(msg.sessions ?? []);
          setSessions(next);
          setMode(msg.mode ?? (next.length > 0 ? "active" : "phase2_standby"));
          return;
        }

        if (msg.type === "session_update" && msg.session) {
          hasLiveSnapshotRef.current = true;
          const updated = msg.session;
          setSessions((prev) => {
            const without = prev.filter((item) => item.session_key !== updated.session_key);
            return sortSessionsNewestFirst([updated, ...without]);
          });
          setMode("active");
          return;
        }

        if (msg.type === "session_removed" && msg.session_key) {
          const removedKey = msg.session_key;
          setSessions((prev) => {
            const next = prev.filter((item) => item.session_key !== removedKey);
            setMode(next.length > 0 ? "active" : "phase2_standby");
            return next;
          });
        }
      };

      ws.onerror = () => {
        // Close handler manages reconnect scheduling.
      };

      ws.onclose = (event: CloseEvent) => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (activeSocket === ws) {
          activeSocket = null;
        }
        if (cancelled || event.code === UNAUTHORIZED_CLOSE_CODE) {
          setConnectionState("disconnected");
          return;
        }

        const delayMs =
          BACKOFF_SCHEDULE_MS[Math.min(retryIndex, BACKOFF_SCHEDULE_MS.length - 1)];
        retryIndex += 1;
        setConnectionState("reconnecting");
        reconnectTimer = window.setTimeout(() => connect(true), delayMs);
      };
    };

    connect(false);

    return () => {
      cancelled = true;
      clearTimers();
      if (activeSocket) {
        try {
          activeSocket.close(1000, "component unmount");
        } catch {
          // Ignore close cleanup errors
        }
        activeSocket = null;
      }
    };
  }, [enabled, token]);

  return {
    sessions,
    mode,
    connectionState,
    removeLocalSession,
  };
}
