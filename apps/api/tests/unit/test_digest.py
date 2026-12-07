"""Unit tests for Digest 3-day retention window and unsaved expiry preserving bookmarks."""

from datetime import UTC, date, datetime, timedelta
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.modules.digest.models import DigestItem
from app.modules.digest.schemas import DigestCreateRequest
from app.modules.digest.service import DIGEST_RETENTION_DAYS, DigestService

VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")


async def test_digest_retention_constant_and_three_day_window_and_purge(
    db_session: AsyncSession,
) -> None:
    """Assert DIGEST_RETENTION_DAYS == 3, feed covers 3 calendar days, purge keeps saved items forever."""
    assert DIGEST_RETENTION_DAYS == 3

    user_id = uuid.uuid4()
    settings = Settings(corbenix_default_user_id=user_id, timezone="Asia/Ho_Chi_Minh")
    svc = DigestService(db_session, settings=settings, user_id=user_id)

    today_vn = date(2026, 12, 6)
    now_utc = datetime(2026, 12, 6, 12, 0, tzinfo=VN_TZ).astimezone(UTC)

    seeds = [
        ("Day 0 (today)", today_vn, False),
        ("Day -1 (yesterday)", today_vn - timedelta(days=1), False),
        ("Day -2 (window edge)", today_vn - timedelta(days=2), False),
        ("Day -3 (expired unsaved)", today_vn - timedelta(days=3), False),
        ("Day -3 (expired but saved)", today_vn - timedelta(days=3), True),
        ("Day -15 (antique saved)", today_vn - timedelta(days=15), True),
    ]
    try:
        for idx, (title, pub_day, is_saved) in enumerate(seeds):
            await svc.create_item(
                DigestCreateRequest(
                    title=title,
                    source_name="Unit Probe",
                    source_url=f"https://example.com/u/{idx}/{pub_day.isoformat()}",
                    category="engineering",
                    published_date=pub_day,
                    summary=f"Summary {title}",
                    is_saved=is_saved,
                ),
                now_utc=now_utc,
            )

        feed = await svc.get_feed(now_utc=now_utc)
        assert feed.retention_days == 3
        assert feed.saved_count == 2
        assert feed.available_dates == [
            today_vn.isoformat(),
            (today_vn - timedelta(days=1)).isoformat(),
            (today_vn - timedelta(days=2)).isoformat(),
        ]

        purged = await DigestService.purge_expired_unsaved(
            db_session,
            retention_days=DIGEST_RETENTION_DAYS,
            timezone="Asia/Ho_Chi_Minh",
            now_utc=now_utc,
            user_id=user_id,
        )
        assert purged == 1

        remaining_titles = set(
            (
                await db_session.execute(
                    select(DigestItem.title).where(DigestItem.user_id == user_id)
                )
            )
            .scalars()
            .all()
        )
        assert remaining_titles == {
            "Day 0 (today)",
            "Day -1 (yesterday)",
            "Day -2 (window edge)",
            "Day -3 (expired but saved)",
            "Day -15 (antique saved)",
        }
    finally:
        await db_session.execute(delete(DigestItem).where(DigestItem.user_id == user_id))
        await db_session.commit()
