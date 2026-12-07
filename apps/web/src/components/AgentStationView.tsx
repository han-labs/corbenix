import { useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Radio,
  Save,
  Send,
  Terminal,
  X,
} from "lucide-react";
import {
  useTestWatchdogAlertMutation,
  useUpdateWatchdogConfigMutation,
  useWatchdogConfigQuery,
} from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import type {
  WatchdogConfigUpdateInput,
  WatchdogConnectionState,
  WatchdogTestAlertResponse,
  WatchdogToolName,
  WatcherSessionSummary,
} from "../types/corbenix";
import { formatVnDateTime } from "../utils/format";
import { WatchdogConnectionPill, WatcherStatusBadge } from "./WatcherStatusBadge";

const DEFAULT_WATCHDOG_FORM: WatchdogConfigUpdateInput = {
  telegram_alerts_enabled: true,
  watch_codex: true,
  watch_antigravity: true,
  notify_done: true,
  notify_waiting_approval: true,
  notify_error: true,
  notify_stalled: true,
  stall_minutes: 10,
  long_command_stall_minutes: 25,
  cooldown_seconds: 180,
};

interface AgentStationViewProps {
  watcherSessions?: WatcherSessionSummary[];
  watcherConnectionState?: WatchdogConnectionState;
  dismissingSessionKey?: string | null;
  onDismissWatcherSession?: (sessionKey: string) => void;
}

function clampInt(value: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function AgentStationView({
  watcherSessions = [],
  watcherConnectionState = "disconnected",
  dismissingSessionKey = null,
  onDismissWatcherSession,
}: AgentStationViewProps) {
  const { locale, t } = useLocale();
  const configQuery = useWatchdogConfigQuery(true);
  const updateMutation = useUpdateWatchdogConfigMutation();
  const testAlertMutation = useTestWatchdogAlertMutation();

  const [form, setForm] = useState<WatchdogConfigUpdateInput>(DEFAULT_WATCHDOG_FORM);
  const [testTool, setTestTool] = useState<WatchdogToolName>("codex");
  const [guideExpanded, setGuideExpanded] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [testResult, setTestResult] = useState<WatchdogTestAlertResponse | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    const data = configQuery.data;
    if (!data) return;
    setForm({
      telegram_alerts_enabled: data.telegram_alerts_enabled,
      watch_codex: data.watch_codex,
      watch_antigravity: data.watch_antigravity,
      notify_done: data.notify_done,
      notify_waiting_approval: data.notify_waiting_approval,
      notify_error: data.notify_error,
      notify_stalled: data.notify_stalled,
      stall_minutes: data.stall_minutes,
      long_command_stall_minutes: data.long_command_stall_minutes,
      cooldown_seconds: data.cooldown_seconds,
    });
  }, [configQuery.data]);

  async function handleSaveConfig() {
    setSaveNotice(null);
    try {
      await updateMutation.mutateAsync(form);
      setSaveNotice({
        kind: "success",
        text: t(
          "Đã lưu cấu hình theo dõi và cảnh báo Telegram.",
          "Saved monitoring and Telegram alert configuration."
        ),
      });
    } catch (err) {
      setSaveNotice({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : t("Không lưu được cấu hình Trạm Agent.", "Could not save Agent Station settings."),
      });
    }
  }

  async function handleTestAlert() {
    setTestError(null);
    try {
      const res = await testAlertMutation.mutateAsync({ tool_name: testTool });
      setTestResult(res);
    } catch (err) {
      setTestResult(null);
      setTestError(
        err instanceof Error
          ? err.message
          : t("Không gửi được cảnh báo thử.", "Could not send test alert.")
      );
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <header className="codex-card px-6 py-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-forest-ink shrink-0" aria-hidden="true" />
            <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
              {t("Trạm Agent", "Agent Station")}
            </h1>
          </div>
          <p className="text-sm text-muted-stone leading-relaxed">
            {t(
              "Theo dõi Codex & Antigravity theo thời gian thực và gửi thông báo qua Telegram.",
              "Monitor local Codex & Antigravity sessions in real time with Telegram notifications."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <WatchdogConnectionPill state={watcherConnectionState} />
          <span className="rounded-full border border-aged-stone bg-vellum px-2.5 py-0.5 text-[12px] font-medium text-muted-stone tabular-nums">
            {watcherSessions.length}{" "}
            {t("phiên", watcherSessions.length === 1 ? "session" : "sessions")}
          </span>
        </div>
      </header>

      {/* Section 1: Realtime Local Coding Agent Sessions */}
      <section aria-label={t("Phiên đang chạy", "Running sessions")} className="codex-card overflow-hidden">
        <div className="px-6 py-4 border-b border-aged-stone/75 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
            <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
              {t("Phiên đang chạy (Realtime)", "Running Sessions (Realtime)")}
            </h2>
          </div>
          <span className="text-[13px] text-muted-stone">
            {t(
              "Cập nhật tức thì qua WebSocket từ máy cá nhân",
              "Streamed live over WebSocket from your local machine"
            )}
          </span>
        </div>

        {watcherSessions.length === 0 ? (
          <div className="px-6 py-6 text-sm text-muted-stone space-y-1 bg-ivory/60">
            <p className="font-medium text-iron-ink">
              {t(
                "Chưa có phiên Codex hoặc Antigravity nào đang chạy trên máy.",
                "No active Codex or Antigravity sessions detected on this machine."
              )}
            </p>
            <p className="text-[13px] text-muted-stone">
              {t(
                "Khi agent cục bộ gửi nhịp tim (heartbeat) hoặc gặp trạng thái chờ duyệt, thẻ phiên sẽ tự xuất hiện tại đây.",
                "When a local agent sends a heartbeat or requests approval, its session card will appear here automatically."
              )}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-aged-stone/70">
            {watcherSessions.map((session) => {
              const isDismissing = dismissingSessionKey === session.session_key;
              return (
                <div
                  key={session.session_key}
                  className="px-6 py-4 flex flex-wrap items-start justify-between gap-3 bg-ivory/75"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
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
                        {t("Cập nhật", "Updated")}: {formatVnDateTime(session.last_heartbeat_at, locale)}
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
                      <span>
                        {isDismissing ? t("Đang xóa...", "Removing...") : t("Xóa", "Dismiss")}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Watchdog & Telegram Alert Configuration */}
      <section
        aria-label={t(
          "Cấu hình theo dõi và thông báo Telegram",
          "Watchdog & Telegram alert configuration"
        )}
        className="codex-card p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-aged-stone/75 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
              <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
                {t("Cấu hình theo dõi & Thông báo Telegram", "Monitoring & Telegram Alerts")}
              </h2>
            </div>
            <p className="text-[13px] text-muted-stone">
              {t(
                "Chọn agent, sự kiện cần báo và ngưỡng chống spam để tránh làm phiền khi build dài.",
                "Choose monitored agents, alert events, and anti-spam thresholds for long builds."
              )}
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 rounded-xl border border-aged-stone bg-vellum px-3.5 py-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.telegram_alerts_enabled}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, telegram_alerts_enabled: e.target.checked }))
              }
              className="h-4 w-4 accent-forest-moss rounded cursor-pointer"
            />
            <span className="text-sm font-medium text-iron-ink">
              {t("Bật thông báo Telegram từ Trạm Agent", "Enable Telegram alerts from Agent Station")}
            </span>
          </label>
        </div>

        {configQuery.isError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {configQuery.error instanceof Error
                ? configQuery.error.message
                : t("Không tải được cấu hình Trạm Agent.", "Could not load Agent Station config.")}
            </span>
          </div>
        )}

        {configQuery.isLoading ? (
          <div className="h-40 rounded-xl bg-parchment/55 animate-pulse border border-aged-stone" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left Column: Sources & Events */}
            <div className="space-y-5">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-iron-ink">
                  {t("Nguồn theo dõi", "Monitored Sources")}
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2.5 rounded-xl border border-aged-stone bg-vellum/80 px-3.5 py-2.5 cursor-pointer hover:bg-parchment/60 transition">
                    <input
                      type="checkbox"
                      checked={form.watch_codex}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, watch_codex: e.target.checked }))
                      }
                      className="h-4 w-4 accent-forest-moss rounded cursor-pointer"
                    />
                    <span className="text-sm font-medium text-iron-ink">Codex</span>
                  </label>

                  <label className="flex items-center gap-2.5 rounded-xl border border-aged-stone bg-vellum/80 px-3.5 py-2.5 cursor-pointer hover:bg-parchment/60 transition">
                    <input
                      type="checkbox"
                      checked={form.watch_antigravity}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, watch_antigravity: e.target.checked }))
                      }
                      className="h-4 w-4 accent-forest-moss rounded cursor-pointer"
                    />
                    <span className="text-sm font-medium text-iron-ink">Antigravity</span>
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-iron-ink">
                  {t("Sự kiện cần báo", "Alert Events")}
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      ["notify_done", t("Hoàn tất", "Completed")],
                      ["notify_waiting_approval", t("Chờ duyệt quyền", "Waiting approval")],
                      ["notify_error", t("Gặp lỗi", "Error")],
                      ["notify_stalled", t("Nghi tạm dừng", "Possibly stalled")],
                    ] as const
                  ).map(([field, label]) => {
                    const checked = form[field];
                    return (
                      <label
                        key={field}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[13px] font-medium cursor-pointer transition ${
                          checked
                            ? "border-forest-moss/55 bg-olive-tint/60 text-iron-ink"
                            : "border-aged-stone bg-vellum/70 text-muted-stone hover:bg-parchment/60"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, [field]: e.target.checked }))
                          }
                          className="h-4 w-4 accent-forest-moss rounded cursor-pointer"
                        />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Anti-spam thresholds */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-iron-ink">
                {t("Chống spam thông minh", "Smart Anti-Spam")}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-1 gap-3">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-aged-stone bg-vellum/80 px-3.5 py-2.5">
                  <label htmlFor="watchdog-stall-min" className="text-[13px] font-medium text-iron-ink">
                    {t("Ngưỡng nghi dừng (phút)", "Stall threshold (min)")}
                  </label>
                  <input
                    id="watchdog-stall-min"
                    type="number"
                    min={1}
                    max={240}
                    value={form.stall_minutes}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        stall_minutes: clampInt(e.target.value, 1, 240, prev.stall_minutes),
                      }))
                    }
                    className="w-24 rounded-lg border border-aged-stone bg-ivory px-2.5 py-1 text-right text-sm font-semibold text-iron-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-forest-moss"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-aged-stone bg-vellum/80 px-3.5 py-2.5">
                  <label htmlFor="watchdog-long-min" className="text-[13px] font-medium text-iron-ink">
                    {t("Lệnh build dài (phút)", "Long build threshold (min)")}
                  </label>
                  <input
                    id="watchdog-long-min"
                    type="number"
                    min={1}
                    max={480}
                    value={form.long_command_stall_minutes}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        long_command_stall_minutes: clampInt(
                          e.target.value,
                          1,
                          480,
                          prev.long_command_stall_minutes
                        ),
                      }))
                    }
                    className="w-24 rounded-lg border border-aged-stone bg-ivory px-2.5 py-1 text-right text-sm font-semibold text-iron-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-forest-moss"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-aged-stone bg-vellum/80 px-3.5 py-2.5">
                  <label htmlFor="watchdog-cooldown-sec" className="text-[13px] font-medium text-iron-ink">
                    {t("Giãn cách nhắc lại (giây)", "Repeat cooldown (sec)")}
                  </label>
                  <input
                    id="watchdog-cooldown-sec"
                    type="number"
                    min={0}
                    max={3600}
                    value={form.cooldown_seconds}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        cooldown_seconds: clampInt(e.target.value, 0, 3600, prev.cooldown_seconds),
                      }))
                    }
                    className="w-24 rounded-lg border border-aged-stone bg-ivory px-2.5 py-1 text-right text-sm font-semibold text-iron-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-forest-moss"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Action Bar */}
        <div className="pt-2 border-t border-aged-stone/75 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={updateMutation.isPending || configQuery.isLoading}
            onClick={() => void handleSaveConfig()}
            className="inline-flex items-center gap-2 rounded-xl bg-forest-moss hover:bg-forest-deep text-parchment px-4 py-2 text-sm font-medium transition cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>
              {updateMutation.isPending
                ? t("Đang lưu...", "Saving...")
                : t("Lưu cấu hình", "Save Settings")}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={t("Chọn công cụ gửi thử", "Select tool for test alert")}
              value={testTool}
              onChange={(e) => setTestTool(e.target.value as WatchdogToolName)}
              className="rounded-xl border border-aged-stone bg-vellum px-3 py-2 text-sm font-medium text-iron-ink focus:outline-none focus:ring-2 focus:ring-forest-moss cursor-pointer"
            >
              <option value="codex">Codex</option>
              <option value="antigravity">Antigravity</option>
            </select>

            <button
              type="button"
              disabled={testAlertMutation.isPending}
              onClick={() => void handleTestAlert()}
              className="inline-flex items-center gap-2 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-4 py-2 text-sm font-medium text-iron-ink transition cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4 text-forest-ink" aria-hidden="true" />
              <span>
                {testAlertMutation.isPending
                  ? t("Đang gửi thử...", "Sending test...")
                  : t("Gửi thử Telegram", "Send Test Telegram")}
              </span>
            </button>
          </div>
        </div>

        {/* Save Banner */}
        {saveNotice && (
          <div
            role={saveNotice.kind === "error" ? "alert" : "status"}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm ${
              saveNotice.kind === "success"
                ? "border-olive/45 bg-olive-tint text-olive-ink"
                : "border-wax-crimson/45 bg-crimson-tint text-crimson-ink"
            }`}
          >
            {saveNotice.kind === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{saveNotice.text}</span>
          </div>
        )}

        {/* Test Error or Preview Card */}
        {testError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-2.5 text-sm text-crimson-ink"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{testError}</span>
          </div>
        )}

        {testResult && (
          <div
            className={`rounded-xl border px-4 py-3 space-y-2 ${
              testResult.ok && testResult.delivered
                ? "border-olive/45 bg-olive-tint/70 text-olive-ink"
                : testResult.ok
                  ? "border-ochre/50 bg-ochre-tint/75 text-ochre-ink"
                  : "border-wax-crimson/45 bg-crimson-tint text-crimson-ink"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{testResult.message}</span>
            </div>

            {testResult.preview_text && (
              <div className="rounded-lg border border-aged-stone bg-ivory px-3.5 py-2.5 text-[13px] text-iron-ink whitespace-pre-wrap leading-relaxed">
                {testResult.preview_text}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 3: Collapsed-by-Default Quick Local Connect Guide */}
      <section aria-label={t("Kết nối nhanh", "Quick Connect")} className="codex-card overflow-hidden">
        <button
          type="button"
          onClick={() => setGuideExpanded((prev) => !prev)}
          aria-expanded={guideExpanded}
          className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-parchment/45 transition cursor-pointer"
        >
          <div className="space-y-0.5">
            <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
              {t("Kết nối nhanh", "Quick Connect")}
            </h2>
            <p className="text-[13px] text-muted-stone">
              {t(
                "Hướng dẫn gắn hook cục bộ cho Codex & Windows Watcher (chỉ đọc, không can thiệp tiến trình).",
                "Guide to attach local hooks for Codex & Windows Watcher (read-only, non-intrusive)."
              )}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-ink shrink-0">
            <span>
              {guideExpanded ? t("Thu gọn", "Hide guide") : t("Mở hướng dẫn", "Show guide")}
            </span>
            {guideExpanded ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {guideExpanded && (
          <div className="border-t border-aged-stone/75 px-6 py-4 space-y-3 text-sm text-iron-ink bg-ivory/65">
            <div className="space-y-1">
              <p className="font-medium text-iron-ink">
                {t("1. Cài đặt Windows Watcher / Startup", "1. Install Windows Watcher / Startup")}
              </p>
              <p className="rounded-lg border border-aged-stone bg-parchment/70 px-3 py-2 text-[13px] text-iron-ink select-all">
                powershell -ExecutionPolicy Bypass -File apps\watcher\install_windows.ps1
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-medium text-iron-ink">
                {t("2. Gửi sự kiện thủ công qua Hook Bridge", "2. Send manual event via Hook Bridge")}
              </p>
              <p className="rounded-lg border border-aged-stone bg-parchment/70 px-3 py-2 text-[13px] text-iron-ink select-all">
                python apps/watcher/hook_bridge.py --tool codex --status waiting_approval --summary &quot;Cần xác nhận lệnh&quot;
              </p>
            </div>
            <p className="text-[13px] text-muted-stone">
              {t(
                "Script gửi nhịp tim tới endpoint POST /api/v1/watchdog/events sử dụng mã truy cập cục bộ đang cấu hình trên máy.",
                "The script pushes heartbeats to POST /api/v1/watchdog/events using your locally configured access token."
              )}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
