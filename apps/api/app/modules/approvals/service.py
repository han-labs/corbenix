"""HITL Approvals service: atomic claim/resume lifecycle and expiry sweeps."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.modules.approvals import repository
from app.modules.approvals.models import PendingApproval
from app.modules.approvals.schemas import PendingApprovalSchema

GraphResumer = Callable[[PendingApproval, str, str, Settings], Awaitable[None]]

_graph_resumer: GraphResumer | None = None


def set_graph_resumer(resumer: GraphResumer | None) -> None:
    """Bind the LangGraph resume callback invoked after atomic `pending -> resolving` claim."""
    global _graph_resumer
    _graph_resumer = resumer


@dataclass(frozen=True)
class ResolveOutcome:
    outcome: Literal["resolved", "already_resolved", "in_progress", "expired", "not_found"]
    approval: PendingApprovalSchema | None


class ApprovalService:
    """Manages HITL `pending_approvals` safely across concurrent Web/Telegram taps."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
        resumer: GraphResumer | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._session = session
        self._user_id = user_id or self._settings.corbenix_default_user_id
        self._resumer = resumer if resumer is not None else _graph_resumer

    async def create_or_get_pending_for_thread(
        self,
        *,
        thread_id: str,
        action_type: str,
        target_task_id: uuid.UUID | None,
        proposed_payload: dict[str, Any],
        summary_text: str,
        now_utc: datetime | None = None,
    ) -> tuple[PendingApprovalSchema, bool]:
        now = now_utc or datetime.now(UTC)
        row, created = await repository.create_or_get_pending(
            self._session,
            user_id=self._user_id,
            thread_id=thread_id,
            action_type=action_type,
            target_task_id=target_task_id,
            proposed_payload=proposed_payload,
            summary_text=summary_text,
            now=now,
            ttl_hours=self._settings.approval_ttl_hours,
        )
        await self._session.flush()
        return PendingApprovalSchema.model_validate(row), created

    async def list_active_approvals(
        self, now_utc: datetime | None = None
    ) -> list[PendingApprovalSchema]:
        now = now_utc or datetime.now(UTC)
        rows = await repository.list_active_approvals(self._session, self._user_id, now)
        await self._session.commit()
        return [PendingApprovalSchema.model_validate(row) for row in rows]

    async def list_active_approvals_dicts(
        self, now_utc: datetime | None = None
    ) -> list[dict[str, Any]]:
        items = await self.list_active_approvals(now_utc=now_utc)
        return [item.model_dump(mode="json") for item in items]

    async def resolve_approval(
        self,
        approval_id: uuid.UUID,
        *,
        decision: Literal["approved", "rejected"],
        source: Literal["web", "telegram"] = "web",
        now_utc: datetime | None = None,
    ) -> ResolveOutcome:
        """Atomically claim `pending -> resolving`, resume LangGraph `thread_id`, and finalize."""
        now = now_utc or datetime.now(UTC)
        claimed = await repository.claim_for_resolution(
            self._session, self._user_id, approval_id, now
        )
        if claimed is None:
            existing = await repository.get_approval(self._session, self._user_id, approval_id)
            if existing is None:
                return ResolveOutcome("not_found", None)
            if existing.status == "pending" and existing.expires_at <= now:
                await repository.expire_stale_approvals(
                    self._session, now, user_id=self._user_id
                )
                await self._session.commit()
                refreshed = await repository.get_approval(self._session, self._user_id, approval_id)
                return ResolveOutcome(
                    "expired", PendingApprovalSchema.model_validate(refreshed or existing)
                )
            if existing.status == "expired":
                return ResolveOutcome("expired", PendingApprovalSchema.model_validate(existing))
            if existing.status == "resolving":
                return ResolveOutcome("in_progress", PendingApprovalSchema.model_validate(existing))
            return ResolveOutcome("already_resolved", PendingApprovalSchema.model_validate(existing))

        # Commit the `resolving` lock before resuming LangGraph so concurrent taps see it immediately.
        await self._session.commit()

        if self._resumer is None:
            await repository.revert_failed_claim(self._session, self._user_id, approval_id, now)
            await self._session.commit()
            raise RuntimeError("No LangGraph resumer registered for approvals.")

        try:
            await self._resumer(claimed, decision, source, self._settings)
        except Exception:
            await repository.revert_failed_claim(
                self._session, self._user_id, approval_id, datetime.now(UTC)
            )
            await self._session.commit()
            raise

        done_at = datetime.now(UTC)
        finalized = await repository.finalize_resolution(
            self._session, self._user_id, approval_id, decision, source, done_at
        )
        await self._session.commit()
        target = finalized or await repository.get_approval(self._session, self._user_id, approval_id)
        return ResolveOutcome("resolved", PendingApprovalSchema.model_validate(target))

    @staticmethod
    async def expire_stale_approvals(
        session: AsyncSession, now_utc: datetime | None = None
    ) -> int:
        now = now_utc or datetime.now(UTC)
        count = await repository.expire_stale_approvals(session, now)
        await session.commit()
        return count


async def provide_pending_approvals_for_dashboard(
    session: AsyncSession, user_id: uuid.UUID
) -> list[dict[str, Any]]:
    """Hook bound to `core_routers.set_pending_approvals_provider`."""
    return await ApprovalService(session, user_id=user_id).list_active_approvals_dicts()
