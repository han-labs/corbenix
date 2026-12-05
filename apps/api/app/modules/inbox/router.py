"""Authenticated Inbox Capture, Provenance, and Media REST endpoints."""

import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile, status
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.inbox import media_service, repository
from app.modules.inbox.media_service import MediaSecurityError, MediaValidationError
from app.modules.inbox.schemas import (
    InboxCaptureRequest,
    InboxCaptureResponse,
    InboxRawRecordSchema,
    SourceChannelLiteral,
)
from app.modules.inbox.service import InboxNotFoundError, InboxService

router = APIRouter(
    prefix="/api/v1/inbox",
    tags=["inbox"],
    dependencies=[Depends(require_bearer_auth)],
)

_ALLOWED_CHANNELS = frozenset(
    ("telegram_text", "telegram_voice", "telegram_image", "telegram_forward", "web")
)


def _get_checkpointer(request: Request):
    return getattr(request.app.state, "checkpointer", None)


@router.post("/capture", response_model=InboxCaptureResponse)
async def capture_inbox(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> InboxCaptureResponse:
    """Ingest text (JSON) or multimodal voice/image (multipart/form-data) via Lossless Graph."""
    content_type = (request.headers.get("content-type") or "").lower()
    checkpointer = _get_checkpointer(request)
    service = InboxService(settings=settings, checkpointer=checkpointer)

    if "multipart/form-data" in content_type:
        form = await request.form()
        raw_text = str(form.get("text") or "").strip()
        channel = str(form.get("source_channel") or "web").strip()
        if channel not in _ALLOWED_CHANNELS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Kênh tiếp nhận không hợp lệ.",
            )
        ext_msg_id = form.get("external_message_id")
        external_message_id = str(ext_msg_id).strip() if ext_msg_id else None

        upload = form.get("file")
        media_bytes: bytes | None = None
        media_mime: str | None = None
        media_filename: str | None = None
        if isinstance(upload, UploadFile) or hasattr(upload, "read"):
            media_bytes = await upload.read()  # type: ignore[union-attr]
            media_mime = getattr(upload, "content_type", None)
            media_filename = getattr(upload, "filename", None)

        if not raw_text and not media_bytes:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Cần cung cấp nội dung văn bản hoặc tệp đính kèm.",
            )
        try:
            return await service.capture(
                text=raw_text,
                source_channel=channel,
                external_message_id=external_message_id,
                media_bytes=media_bytes,
                media_mime=media_mime,
                media_filename=media_filename,
            )
        except MediaValidationError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        except MediaSecurityError as exc:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc

    # Default: JSON body matching `InboxCaptureInput`
    try:
        raw_json = await request.json()
        payload = InboxCaptureRequest.model_validate(raw_json)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=json.loads(exc.json()),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Dữ liệu gửi lên không hợp lệ.",
        ) from exc

    source_channel: SourceChannelLiteral = payload.source_channel
    return await service.capture(
        text=payload.text,
        source_channel=source_channel,
        external_message_id=payload.external_message_id,
    )


@router.get("/{raw_id}", response_model=InboxRawRecordSchema)
async def get_inbox_raw(
    raw_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> InboxRawRecordSchema:
    """Return immutable `inbox_raw` provenance record."""
    try:
        return await InboxService(settings=settings).get_raw_record(session, raw_id)
    except InboxNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/{raw_id}/media")
async def get_inbox_media(
    raw_id: str,
    request: Request,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Response:
    """Stream authenticated raw media bytes after strict path-traversal validation."""
    if any(bad in raw_id for bad in ("..", "/", "\\", "\x00")) or any(
        ".." in str(val) for val in request.query_params.values()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Đường dẫn tệp không hợp lệ.",
        )

    try:
        parsed_raw_id = uuid.UUID(raw_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Mã bản ghi không hợp lệ.",
        ) from exc

    row = await repository.get_inbox_raw(
        session, settings.corbenix_default_user_id, parsed_raw_id
    )
    if row is None or not row.media_path or row.media_purged_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy tệp đính kèm hoặc tệp đã được dọn.",
        )

    try:
        safe_path = media_service.resolve_safe_media_path(settings.media_root, row.media_path)
    except MediaSecurityError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc

    if not safe_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tệp đính kèm không tồn tại trên ổ lưu trữ.",
        )

    mime = media_service.guess_media_mime(safe_path)
    return Response(content=safe_path.read_bytes(), media_type=mime)
