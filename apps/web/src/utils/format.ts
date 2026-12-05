const VN_TIMEZONE = "Asia/Ho_Chi_Minh";

export function formatVnDateTime(iso: string | null | undefined): string {
  if (!iso) return "No deadline";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatRelativeDeadline(
  iso: string | null | undefined,
  now: Date = new Date()
): { label: string; isOverdue: boolean; isUrgentSoon: boolean } {
  if (!iso) {
    return { label: "Unscheduled", isOverdue: false, isUrgentSoon: false };
  }
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return { label: iso, isOverdue: false, isUrgentSoon: false };
  }
  const diffMs = target.getTime() - now.getTime();
  const absHours = Math.abs(diffMs) / 3_600_000;

  if (diffMs < 0) {
    const label =
      absHours < 24
        ? `Overdue ${Math.max(1, Math.round(absHours))}h`
        : `Overdue ${Math.max(1, Math.round(absHours / 24))}d`;
    return { label, isOverdue: true, isUrgentSoon: true };
  }
  if (absHours <= 48) {
    const label =
      absHours < 1
        ? `Due in ${Math.max(1, Math.round(diffMs / 60_000))}m`
        : `Due in ${Math.round(absHours)}h`;
    return { label, isOverdue: false, isUrgentSoon: true };
  }
  return {
    label: formatVnDateTime(iso),
    isOverdue: false,
    isUrgentSoon: false,
  };
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalValue(localStr: string): string | null {
  const trimmed = localStr.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function formatUsd(amount: number | null | undefined): string {
  const val = Number(amount ?? 0);
  if (!Number.isFinite(val)) return "$0.00";
  return val < 0.01 && val > 0 ? `$${val.toFixed(4)}` : `$${val.toFixed(2)}`;
}

export function currentVnYearMonth(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: VN_TIMEZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

export function formatSourceChannel(channel: string): string {
  switch (channel) {
    case "telegram_text":
      return "Telegram Text";
    case "telegram_voice":
      return "Telegram Voice (Whisper)";
    case "telegram_image":
      return "Telegram Screenshot";
    case "telegram_forward":
      return "Telegram Forwarded";
    case "web":
      return "Web Quick Capture";
    default:
      return channel;
  }
}
