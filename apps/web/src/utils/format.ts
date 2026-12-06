const VN_TIMEZONE = "Asia/Ho_Chi_Minh";

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^https?:\/\/\S+$/i.test(url.trim());
}

export function formatVnGreeting(now: Date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: VN_TIMEZONE,
    hour: "numeric",
    hour12: false,
  }).format(now);
  const hour = Number.parseInt(hourStr, 10);
  if (hour >= 5 && hour < 11) return "Chào buổi sáng";
  if (hour >= 11 && hour < 14) return "Chào buổi trưa";
  if (hour >= 14 && hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

export function formatVnShortDate(yyyyMmDd: string): string {
  const parts = yyyyMmDd.split("-");
  if (parts.length !== 3) return yyyyMmDd;
  return `${parts[2]}/${parts[1]}`;
}

export function formatVnFullDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(now);
}

export function formatVnDateTime(iso: string | null | undefined): string {
  if (!iso) return "Không đặt hạn";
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
    return { label: "Chưa đặt hạn", isOverdue: false, isUrgentSoon: false };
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
        ? `Quá hạn ${Math.max(1, Math.round(absHours))} giờ`
        : `Quá hạn ${Math.max(1, Math.round(absHours / 24))} ngày`;
    return { label, isOverdue: true, isUrgentSoon: true };
  }
  if (absHours <= 48) {
    const label =
      absHours < 1
        ? `Còn ${Math.max(1, Math.round(diffMs / 60_000))} phút`
        : `Còn ${Math.round(absHours)} giờ`;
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
      return "Tin nhắn Telegram";
    case "telegram_voice":
      return "Tin nhắn thoại Telegram";
    case "telegram_image":
      return "Ảnh chụp từ Telegram";
    case "telegram_forward":
      return "Tin nhắn chuyển tiếp";
    case "web":
      return "Nhập nhanh trên web";
    default:
      return channel;
  }
}

export function formatApprovalActionType(actionType: string): string {
  switch (actionType) {
    case "update_task":
      return "Đề xuất cập nhật việc";
    case "delete_task":
      return "Đề xuất xóa việc";
    case "reschedule_task":
      return "Đề xuất dời hạn";
    default:
      return "Đề xuất thay đổi";
  }
}
