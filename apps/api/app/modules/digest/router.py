"""Authenticated Daily Tech Digest REST endpoints matching Contract v1.2."""

from datetime import date
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.digest.schemas import (
    DigestCreateRequest,
    DigestFeedResponse,
    DigestItemSchema,
)
from app.modules.digest.service import DigestService

router = APIRouter(
    prefix="/api/v1/digest",
    tags=["digest"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.get("", response_model=DigestFeedResponse)
async def get_digest_feed(
    date_param: str | None = Query(default=None, alias="date"),
    saved_only: bool = Query(default=False),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestFeedResponse:
    """Return daily tech digest feed or saved reading archive."""
    parsed_date: date | None = None
    if date_param is not None and date_param.strip():
        try:
            parsed_date = date.fromisoformat(date_param.strip())
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Tham số date phải theo định dạng YYYY-MM-DD.",
            ) from exc

    return await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).get_feed(target_date=parsed_date, saved_only=saved_only)


@router.post("", response_model=DigestItemSchema, status_code=status.HTTP_201_CREATED)
async def create_digest_item(
    payload: DigestCreateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestItemSchema:
    """Create or update a curated digest item (validated http/https URL)."""
    return await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).create_item(payload)


@router.post("/{item_id}/toggle-save", response_model=DigestItemSchema)
async def toggle_save_digest_item(
    item_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestItemSchema:
    """Toggle `is_saved` so the article is preserved past 7-day auto-purge."""
    updated = await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).toggle_save(item_id)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bài viết trong bản tin.",
        )
    return updated


@router.post("/{item_id}/mark-read", response_model=DigestItemSchema)
async def mark_read_digest_item(
    item_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestItemSchema:
    """Mark a digest article as read."""
    updated = await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).mark_read(item_id)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bài viết trong bản tin.",
        )
    return updated
