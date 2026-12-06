"""Deterministic Daily Rhythm formatter (08:00 Morning Briefing & 21:30 Evening Wrap-up)."""

from datetime import UTC, datetime, timedelta
from typing import Literal
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.modules.planning.schemas import RhythmPreviewSchema
from app.modules.planning.service import LIFE_AREAS, PlanningService

LIFE_AREA_VI_LABELS: dict[str, str] = {
    "work": "Công việc",
    "study": "Học tập",
    "personal_project": "Dự án cá nhân",
    "life": "Đời sống",
}


class RhythmService:
    """Builds concise 3-5 second scannable briefings strictly from deterministic SQL state."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        user_id: uuid.UUID | None = None,
        timezone: str | None = None,
    ) -> None:
        settings = get_settings()
        self._session = session
        self._user_id = user_id or settings.corbenix_default_user_id
        self._tz_name = timezone or settings.timezone
        self._tz = ZoneInfo(self._tz_name)
        self._planning = PlanningService(
            session, user_id=self._user_id, timezone=self._tz_name
        )

    def _fmt_due(self, due_at: datetime | None) -> str:
        if due_at is None:
            return "Chưa đặt hạn"
        return due_at.astimezone(self._tz).strftime("%d/%m %H:%M")

    async def build_morning_briefing(
        self, now_utc: datetime | None = None
    ) -> RhythmPreviewSchema:
        """08:00 VN Morning Briefing: Tier 1 + Tier 2 counts + overload/stale alerts."""
        now = now_utc or datetime.now(UTC)
        ws = await self._planning.get_two_tier_workspace(now)
        local_now = now.astimezone(self._tz)

        lines: list[str] = [
            f"CORBENIX — ĐIỂM TIN SÁNG ({local_now.strftime('%d/%m/%Y %H:%M')} VN)",
            "Chào buổi sáng tại Corbenix. Liod đã điểm qua lịch trình hôm nay...",
            "",
            f"3 việc ưu tiên hôm nay ({len(ws.tier1)}/3):",
        ]
        if not ws.tier1:
            lines.append("  • Trống — hãy thêm mới hoặc ghim từ danh sách Tất cả việc.")
        else:
            for idx, task in enumerate(ws.tier1, start=1):
                tag = LIFE_AREA_VI_LABELS.get(task.life_area, task.life_area)
                due_txt = self._fmt_due(task.due_at)
                lines.append(f"  {idx}. [{tag}] {task.title} ({due_txt})")
                if task.first_step:
                    lines.append(f"     ↳ Bước 2–5 phút: {task.first_step}")

        if ws.tier1_overflow_count > 0:
            lines.append(
                f"  (+{ws.tier1_overflow_count} việc ưu tiên khác trong danh sách Tất cả việc)"
            )

        tier2_parts = [
            f"{LIFE_AREA_VI_LABELS[area]}: {ws.tier2[area].count}"
            for area in LIFE_AREAS
        ]
        lines.extend(
            [
                "",
                f"Tổng quan 4 mảng — Tổng mở: {ws.open_total} | Đã xong hôm nay: {ws.completed_today}",
                "  " + " · ".join(tier2_parts),
            ]
        )

        if ws.overload_days:
            overload_txt = ", ".join(
                f"{day.date} ({day.count} việc)" for day in ws.overload_days
            )
            lines.append(f"Cảnh báo dồn hạn (>=3/ngày): {overload_txt}")
        if ws.stale_tasks:
            lines.append(f"Cảnh báo bỏ quên (>5 ngày): {len(ws.stale_tasks)} đầu việc")
        if not ws.overload_days and not ws.stale_tasks:
            lines.append("Nhịp hạn ổn định — không có dồn hạn hay việc bỏ quên.")

        return RhythmPreviewSchema(
            kind="morning",
            generated_at=now,
            message_text="\n".join(lines),
        )

    async def build_evening_wrapup(
        self, now_utc: datetime | None = None
    ) -> RhythmPreviewSchema:
        """21:30 VN Evening Wrap-up: completed today, rollover prompt, next-48h deadlines."""
        now = now_utc or datetime.now(UTC)
        ws = await self._planning.get_two_tier_workspace(now)
        local_now = now.astimezone(self._tz)
        horizon = now + timedelta(hours=48)

        all_open = list(ws.tier1)
        for area in LIFE_AREAS:
            all_open.extend(ws.tier2[area].items)

        upcoming_48h = [
            t for t in all_open if t.due_at is not None and t.due_at <= horizon
        ]

        lines: list[str] = [
            f"CORBENIX — CHỐT NGÀY TỐI ({local_now.strftime('%d/%m/%Y %H:%M')} VN)",
            "",
            f"Đã hoàn thành hôm nay: {ws.completed_today} đầu việc.",
            f"Còn mở cần xác nhận chuyển ngày: {ws.open_total} đầu việc.",
        ]

        if all_open:
            lines.append(
                "Việc còn dở ưu tiên (xác nhận giữ nguyên hoặc gửi yêu cầu dời hạn vào Chờ duyệt):"
            )
            for task in all_open[:5]:
                lines.append(f"  • {task.title} ({self._fmt_due(task.due_at)})")

        lines.append("")
        lines.append(f"Hạn chót trong 48 giờ tới ({len(upcoming_48h)}):")
        if not upcoming_48h:
            lines.append("  • Không có hạn chót gấp trong 48 giờ tới.")
        else:
            for task in upcoming_48h[:6]:
                prefix = "QUÁ HẠN" if task.is_overdue else self._fmt_due(task.due_at)
                lines.append(f"  • [{prefix}] {task.title}")

        return RhythmPreviewSchema(
            kind="evening",
            generated_at=now,
            message_text="\n".join(lines),
        )

    async def build_preview(
        self, kind: Literal["morning", "evening"], now_utc: datetime | None = None
    ) -> RhythmPreviewSchema:
        """Dispatch Morning or Evening deterministic briefing."""
        if kind == "morning":
            return await self.build_morning_briefing(now_utc=now_utc)
        return await self.build_evening_wrapup(now_utc=now_utc)
