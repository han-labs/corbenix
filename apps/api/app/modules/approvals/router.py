"""Authenticated HITL Approvals REST endpoints matching Contract v1.0."""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession
import uuid

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.approvals.schemas import ApprovalResolveRequest, PendingApprovalSchema
from app.modules.approvals.service import ApprovalService

router = APIRouter(
    prefix="/api/v1/approvals",
    tags=["approvals"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.get("", response_model=list[PendingApprovalSchema])
async def list_pending_approvals(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[PendingApprovalSchema]:
    """List non-expired active pending approvals."""
    return await ApprovalService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).list_active_approvals()


@router.post("/{approval_id}/resolve", response_model=PendingApprovalSchema)
async def resolve_approval(
    approval_id: uuid.UUID,
    payload: ApprovalResolveRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> PendingApprovalSchema | JSONResponse:
    """Resolve an approval atomically (`pending -> resolving -> approved|rejected`)."""
    service = ApprovalService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    )
    result = await service.resolve_approval(
        approval_id, decision=payload.decision, source=payload.source
    )

    if result.outcome == "not_found" or result.approval is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy đề xuất chờ duyệt.",
        )
    if result.outcome == "expired":
        return JSONResponse(
            status_code=status.HTTP_410_GONE,
            content={
                "detail": "Đề xuất này đã hết hạn sau 24 giờ và đã tự động hủy.",
                "approval_status": "expired",
                "id": str(result.approval.id),
            },
        )
    if result.outcome == "in_progress":
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "detail": "Đề xuất này đang được xử lý, vui lòng chờ trong giây lát.",
                "approval_status": "resolving",
                "id": str(result.approval.id),
            },
        )
    if result.outcome == "already_resolved":
        status_vi = "đã phê duyệt" if result.approval.status == "approved" else "đã từ chối"
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "detail": f"Đề xuất này đã được xử lý trước đó ({status_vi}).",
                "approval_status": result.approval.status,
                "id": str(result.approval.id),
            },
        )

    return result.approval
