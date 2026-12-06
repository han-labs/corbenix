"""Authenticated Daily Tech Digest, AI RSS Sources, and Refresh endpoints (Contract v3.0)."""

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
    DigestRefreshResponse,
    DigestSourceCreateRequest,
    DigestSourceDeleteResponse,
    DigestSourceSchema,
    DigestSourceUpdateRequest,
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


@router.get("/sources", response_model=list[DigestSourceSchema])
async def list_digest_sources(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[DigestSourceSchema]:
    """Return user's AI RSS/blog whitelist sources (auto-seeded with 6 top AI feeds if empty)."""
    return await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).list_sources()


@router.post("/sources", response_model=DigestSourceSchema, status_code=status.HTTP_201_CREATED)
async def create_digest_source(
    payload: DigestSourceCreateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestSourceSchema:
    """Create or enable a whitelisted AI RSS/blog source."""
    return await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).create_source(payload)


@router.patch("/sources/{source_id}", response_model=DigestSourceSchema)
async def update_digest_source(
    source_id: uuid.UUID,
    payload: DigestSourceUpdateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestSourceSchema:
    """Toggle `enabled` or update name/type of a whitelisted AI digest source."""
    updated = await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).update_source(source_id, payload)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy nguồn tin AI.",
        )
    return updated


@router.delete("/sources/{source_id}", response_model=DigestSourceDeleteResponse)
async def delete_digest_source(
    source_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestSourceDeleteResponse:
    """Remove a source from the user's AI digest whitelist."""
    deleted = await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).delete_source(source_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy nguồn tin AI.",
        )
    return DigestSourceDeleteResponse(deleted=True, id=source_id)


@router.post("/refresh", response_model=DigestRefreshResponse)
async def refresh_digest_from_sources(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestRefreshResponse:
    """Fetch enabled AI RSS feeds, filter drama, run Maker–Critic grounding, and publish cleanly."""
    return await DigestService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).refresh_from_sources()


@router.post("/{item_id}/toggle-save", response_model=DigestItemSchema)
async def toggle_save_digest_item(
    item_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DigestItemSchema:
    """Toggle `is_saved` so the article is preserved past 3-day auto-purge."""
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
