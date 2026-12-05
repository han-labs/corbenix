"""Pydantic v2 schemas for HITL Approvals matching Contract v1.0 & apps/web."""

from datetime import datetime
from typing import Any, Literal
import uuid

from pydantic import BaseModel, ConfigDict

ApprovalActionLiteral = Literal["update_task", "delete_task", "reschedule_task"]
ApprovalStatusLiteral = Literal["pending", "resolving", "approved", "rejected", "expired"]
ApprovalSourceLiteral = Literal["web", "telegram"]


class PendingApprovalSchema(BaseModel):
    """Serialized approval item matching `PendingApproval` in apps/web/src/types/corbenix.ts."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    thread_id: str
    action_type: ApprovalActionLiteral
    target_task_id: uuid.UUID | None = None
    proposed_payload: dict[str, Any]
    summary_text: str
    status: ApprovalStatusLiteral
    expires_at: datetime
    resolved_at: datetime | None = None
    resolved_via: ApprovalSourceLiteral | None = None
    created_at: datetime


class ApprovalResolveRequest(BaseModel):
    """Decision payload matching `ApprovalResolveInput` in apps/web."""

    decision: Literal["approved", "rejected"]
    source: ApprovalSourceLiteral = "web"
