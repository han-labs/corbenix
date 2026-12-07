import { useLocale } from "../i18n/LocaleContext";
import type { WatchdogConnectionState, WatcherSessionStatus } from "../types/corbenix";

export const WATCHER_CONNECTION_META: Record<
  WatchdogConnectionState,
  { label: string; labelEn: string; dotClass: string; pillClass: string }
> = {
  connected: {
    label: "Kết nối trực tiếp",
    labelEn: "Live connected",
    dotClass: "bg-olive-ink",
    pillClass: "border-olive/45 bg-olive-tint text-olive-ink",
  },
  reconnecting: {
    label: "Đang kết nối lại",
    labelEn: "Reconnecting",
    dotClass: "bg-ochre-ink",
    pillClass: "border-ochre/45 bg-ochre-tint text-ochre-ink",
  },
  connecting: {
    label: "Đang kết nối",
    labelEn: "Connecting",
    dotClass: "bg-slate-ink",
    pillClass: "border-slate-ink/35 bg-slate-tint text-slate-ink",
  },
  disconnected: {
    label: "Chờ kết nối",
    labelEn: "Waiting",
    dotClass: "bg-muted-stone",
    pillClass: "border-aged-stone bg-vellum text-muted-stone",
  },
};

export function WatchdogConnectionPill({
  state,
}: {
  state: WatchdogConnectionState;
}) {
  const { locale } = useLocale();
  const meta = WATCHER_CONNECTION_META[state] ?? WATCHER_CONNECTION_META.disconnected;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap ${meta.pillClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
      <span>{locale === "en" ? meta.labelEn : meta.label}</span>
    </span>
  );
}

export const WATCHER_STATUS_META: Record<
  WatcherSessionStatus,
  { label: string; labelEn: string; pillClass: string }
> = {
  running: {
    label: "Đang chạy",
    labelEn: "Running",
    pillClass: "border-slate-ink/35 bg-slate-tint text-slate-ink",
  },
  waiting_approval: {
    label: "Chờ duyệt quyền",
    labelEn: "Waiting approval",
    pillClass: "border-ochre/65 bg-ochre-tint text-ochre-ink",
  },
  done: {
    label: "Hoàn tất",
    labelEn: "Completed",
    pillClass: "border-olive/50 bg-olive-tint text-olive-ink",
  },
  error: {
    label: "Lỗi",
    labelEn: "Error",
    pillClass: "border-wax-crimson/50 bg-crimson-tint text-crimson-ink",
  },
  stalled: {
    label: "Nghi treo",
    labelEn: "Possibly stalled",
    pillClass: "border-wax-crimson/45 bg-ochre-tint text-crimson-ink",
  },
};

export function WatcherStatusBadge({ status }: { status: WatcherSessionStatus }) {
  const { locale } = useLocale();
  const meta = WATCHER_STATUS_META[status] ?? WATCHER_STATUS_META.running;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap ${meta.pillClass}`}
    >
      {locale === "en" ? meta.labelEn : meta.label}
    </span>
  );
}
