import type { WatcherSessionStatus } from "../types/corbenix";

export const WATCHER_STATUS_META: Record<
  WatcherSessionStatus,
  { label: string; pillClass: string }
> = {
  running: {
    label: "Đang chạy",
    pillClass: "border-slate-ink/35 bg-slate-tint text-slate-ink",
  },
  waiting_approval: {
    label: "Chờ duyệt quyền",
    pillClass: "border-ochre/65 bg-ochre-tint text-ochre-ink",
  },
  done: {
    label: "Hoàn tất",
    pillClass: "border-olive/50 bg-olive-tint text-olive-ink",
  },
  error: {
    label: "Lỗi",
    pillClass: "border-wax-crimson/50 bg-crimson-tint text-crimson-ink",
  },
  stalled: {
    label: "Nghi treo",
    pillClass: "border-wax-crimson/45 bg-ochre-tint text-crimson-ink",
  },
};

export function WatcherStatusBadge({ status }: { status: WatcherSessionStatus }) {
  const meta = WATCHER_STATUS_META[status] ?? WATCHER_STATUS_META.running;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap ${meta.pillClass}`}
    >
      {meta.label}
    </span>
  );
}
