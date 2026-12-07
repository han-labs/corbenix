import type { Locale } from "../i18n/LocaleContext";

const VN_TIMEZONE = "Asia/Ho_Chi_Minh";

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^https?:\/\/\S+$/i.test(url.trim());
}

export function formatVnGreeting(now: Date = new Date(), locale: Locale = "vi"): string {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: VN_TIMEZONE,
    hour: "numeric",
    hour12: false,
  }).format(now);
  const hour = Number.parseInt(hourStr, 10);
  if (locale === "en") {
    if (hour >= 5 && hour < 12) return "Good morning";
    if (hour >= 12 && hour < 18) return "Good afternoon";
    return "Good evening";
  }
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

export function formatVnFullDate(now: Date = new Date(), locale: Locale = "vi"): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "vi-VN", {
    timeZone: VN_TIMEZONE,
    weekday: "long",
    day: "2-digit",
    month: locale === "en" ? "short" : "2-digit",
    year: "numeric",
  }).format(now);
}

export function formatVnDateTime(
  iso: string | null | undefined,
  locale: Locale = "vi"
): string {
  if (!iso) return locale === "en" ? "No due date" : "Không đặt hạn";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "vi-VN", {
    timeZone: VN_TIMEZONE,
    day: "2-digit",
    month: locale === "en" ? "short" : "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatRelativeDeadline(
  iso: string | null | undefined,
  now: Date = new Date(),
  locale: Locale = "vi"
): { label: string; isOverdue: boolean; isUrgentSoon: boolean } {
  if (!iso) {
    return {
      label: locale === "en" ? "No due date" : "Chưa đặt hạn",
      isOverdue: false,
      isUrgentSoon: false,
    };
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
        ? locale === "en"
          ? `Overdue ${Math.max(1, Math.round(absHours))}h`
          : `Quá hạn ${Math.max(1, Math.round(absHours))} giờ`
        : locale === "en"
          ? `Overdue ${Math.max(1, Math.round(absHours / 24))}d`
          : `Quá hạn ${Math.max(1, Math.round(absHours / 24))} ngày`;
    return { label, isOverdue: true, isUrgentSoon: true };
  }
  if (absHours <= 48) {
    const label =
      absHours < 1
        ? locale === "en"
          ? `Due in ${Math.max(1, Math.round(diffMs / 60_000))}m`
          : `Còn ${Math.max(1, Math.round(diffMs / 60_000))} phút`
        : locale === "en"
          ? `Due in ${Math.round(absHours)}h`
          : `Còn ${Math.round(absHours)} giờ`;
    return { label, isOverdue: false, isUrgentSoon: true };
  }
  return {
    label: formatVnDateTime(iso, locale),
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

export function formatSourceChannel(channel: string, locale: Locale = "vi"): string {
  switch (channel) {
    case "telegram_text":
      return locale === "en" ? "Telegram text" : "Tin nhắn Telegram";
    case "telegram_voice":
      return locale === "en" ? "Telegram voice" : "Tin nhắn thoại Telegram";
    case "telegram_image":
      return locale === "en" ? "Telegram image" : "Ảnh chụp từ Telegram";
    case "telegram_forward":
      return locale === "en" ? "Telegram forward" : "Tin nhắn chuyển tiếp";
    case "web":
      return locale === "en" ? "Web quick capture" : "Nhập nhanh trên web";
    default:
      return channel;
  }
}

export function formatApprovalActionType(
  actionType: string,
  locale: Locale = "vi"
): string {
  switch (actionType) {
    case "update_task":
      return locale === "en" ? "Proposed task update" : "Đề xuất cập nhật việc";
    case "delete_task":
      return locale === "en" ? "Proposed task deletion" : "Đề xuất xóa việc";
    case "reschedule_task":
      return locale === "en" ? "Proposed reschedule" : "Đề xuất dời hạn";
    default:
      return locale === "en" ? "Proposed change" : "Đề xuất thay đổi";
  }
}
