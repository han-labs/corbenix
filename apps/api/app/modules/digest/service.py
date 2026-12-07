"""Digest service: daily feed browsing, save/read mutations, and 3-day purge preserving saved items."""

from datetime import UTC, date, datetime, timedelta
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.modules.digest import repository
from app.modules.digest.schemas import (
    DigestCreateRequest,
    DigestFeedResponse,
    DigestItemSchema,
)

DIGEST_RETENTION_DAYS = 3


class DigestService:
    """Manages daily tech digest feed, bookmarking, and 7-day automatic retention cleanup."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._session = session
        self._user_id = user_id or self._settings.corbenix_default_user_id
        self._tz = ZoneInfo(self._settings.timezone)

    def _today_vn(self, now_utc: datetime | None = None) -> date:
        now = now_utc or datetime.now(UTC)
        if now.tzinfo is None:
            now = now.replace(tzinfo=UTC)
        return now.astimezone(self._tz).date()

    async def create_item(
        self, payload: DigestCreateRequest, *, now_utc: datetime | None = None
    ) -> DigestItemSchema:
        pub_date = payload.published_date or self._today_vn(now_utc)
        row = await repository.upsert_item(
            self._session,
            user_id=self._user_id,
            title=payload.title,
            source_name=payload.source_name,
            source_url=payload.source_url,
            category=payload.category,
            published_date=pub_date,
            summary=payload.summary,
            key_takeaways=payload.key_takeaways,
            reader_content=payload.reader_content or payload.summary,
            is_saved=payload.is_saved,
            is_read=payload.is_read,
        )
        await self._session.commit()
        await self._session.refresh(row)
        return DigestItemSchema.model_validate(row)

    async def get_feed(
        self,
        *,
        target_date: date | None = None,
        saved_only: bool = False,
        now_utc: datetime | None = None,
        retention_days: int = DIGEST_RETENTION_DAYS,
    ) -> DigestFeedResponse:
        today_vn = self._today_vn(now_utc)
        window_days = max(1, retention_days)
        min_date = today_vn - timedelta(days=window_days - 1)
        avail_dates = await repository.list_available_dates(self._session, self._user_id, min_date)
        saved_count = await repository.count_saved(self._session, self._user_id)

        if saved_only:
            rows = await repository.list_saved(self._session, self._user_id)
            selected: str | None = None
        else:
            resolved_date = target_date or (
                avail_dates[0] if avail_dates else await repository.latest_published_date(self._session, self._user_id)
            )
            selected = resolved_date.isoformat() if resolved_date is not None else None
            rows = (
                await repository.list_by_date(self._session, self._user_id, resolved_date)
                if resolved_date is not None
                else []
            )

        return DigestFeedResponse(
            items=[DigestItemSchema.model_validate(r) for r in rows],
            selected_date=selected,
            available_dates=[d.isoformat() for d in avail_dates],
            saved_count=saved_count,
            retention_days=retention_days,
        )

    async def toggle_save(self, item_id: uuid.UUID) -> DigestItemSchema | None:
        row = await repository.get_by_id(self._session, self._user_id, item_id)
        if row is None:
            return None
        row.is_saved = not row.is_saved
        await self._session.commit()
        await self._session.refresh(row)
        return DigestItemSchema.model_validate(row)

    async def mark_read(self, item_id: uuid.UUID) -> DigestItemSchema | None:
        row = await repository.get_by_id(self._session, self._user_id, item_id)
        if row is None:
            return None
        row.is_read = True
        await self._session.commit()
        await self._session.refresh(row)
        return DigestItemSchema.model_validate(row)

    @staticmethod
    async def purge_expired_unsaved(
        session: AsyncSession,
        *,
        retention_days: int = DIGEST_RETENTION_DAYS,
        timezone: str = "Asia/Ho_Chi_Minh",
        now_utc: datetime | None = None,
        user_id: uuid.UUID | None = None,
    ) -> int:
        """Delete unsaved digest entries older than `retention_days`; saved items are preserved forever."""
        now = now_utc or datetime.now(UTC)
        if now.tzinfo is None:
            now = now.replace(tzinfo=UTC)
        today_vn = now.astimezone(ZoneInfo(timezone)).date()
        window_days = max(1, retention_days)
        cutoff_date = today_vn - timedelta(days=window_days - 1)
        deleted = await repository.purge_unsaved_before(session, cutoff_date, user_id=user_id)
        await session.commit()
        return deleted
