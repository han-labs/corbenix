"""Public service orchestrating persistent Liod chat, 3-tier memory & inline approvals."""

from datetime import UTC, datetime, timedelta
import logging
from typing import Any
import uuid

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import LLMRouter
from app.core.telemetry import TraceContext, new_trace_id
from app.modules.agent_chat import repository
from app.modules.agent_chat.graph import LiodAgentGraph
from app.modules.agent_chat.memory_engine import (
    consolidate_memory_and_lifecycle,
    extract_and_upsert_memories,
    refresh_rolling_summary_if_needed,
    should_extract_long_term_memory,
)
from app.modules.agent_chat.schemas import (
    ChatClearResponse,
    ChatHistoryResponse,
    ChatInlineApprovalSchema,
    ChatMessageSchema,
    ChatSendRequest,
    ChatThreadCreateRequest,
    ChatThreadDeleteResponse,
    ChatThreadSummarySchema,
    ChatTurnResponse,
    ConsolidationResponse,
    UserMemoryDeleteResponse,
    UserMemorySchema,
    UserMemoryUpsertRequest,
)
from app.modules.agent_config.service import AgentConfigService
from app.modules.approvals.service import ApprovalService
from app.modules.telemetry.service import TelemetryService

logger = logging.getLogger(__name__)


class AgentChatService:
    """Manages Liod conversation history, 3-tier memory, active LLM routing, and inline HITL."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
        router: LLMRouter | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._session = session
        self._user_id = user_id or self._settings.corbenix_default_user_id
        self._injected_router = router

    async def _build_router(self) -> tuple[LLMRouter, TelemetryService, Any]:
        cfg_service = AgentConfigService(
            self._session, settings=self._settings, user_id=self._user_id
        )
        cfg = await cfg_service.get_config()
        runtime_llm = await cfg_service.build_runtime_llm_config()
        telemetry = TelemetryService(
            self._session,
            user_id=self._user_id,
            timezone=self._settings.timezone,
            budget_usd=cfg.monthly_budget_usd,
        )
        router = self._injected_router or LLMRouter.from_runtime_config(
            runtime_llm, recorder=telemetry
        )
        return router, telemetry, cfg

    async def _active_approvals_by_id(self) -> dict[str, ChatInlineApprovalSchema]:
        try:
            active = await ApprovalService(
                self._session, settings=self._settings, user_id=self._user_id
            ).list_active_approvals()
        except Exception:
            logger.debug("Active approval enrichment skipped cleanly.", exc_info=True)
            return {}
        return {
            str(a.id): ChatInlineApprovalSchema(
                id=a.id,
                action_type=a.action_type,
                summary_text=a.summary_text,
                status=a.status,
                expires_at=a.expires_at,
            )
            for a in active
        }

    def _to_message_schema(
        self,
        row: Any,
        active_map: dict[str, ChatInlineApprovalSchema],
    ) -> ChatMessageSchema:
        schema = ChatMessageSchema.model_validate(row)
        inline = [
            active_map[str(aid)]
            for aid in (schema.approval_ids or [])
            if str(aid) in active_map
        ]
        return schema.model_copy(update={"pending_approvals": inline})

    async def get_history(
        self, *, thread_id: str = "default", limit: int = 30
    ) -> ChatHistoryResponse:
        rows = await repository.list_messages(
            self._session,
            user_id=self._user_id,
            thread_id=thread_id,
            limit=limit,
        )
        active_map = (
            await self._active_approvals_by_id()
            if any(getattr(r, "approval_ids", None) for r in rows)
            else {}
        )
        return ChatHistoryResponse(
            thread_id=thread_id,
            messages=[self._to_message_schema(r, active_map) for r in rows],
        )

    async def clear_history(self, *, thread_id: str = "default") -> ChatClearResponse:
        await repository.clear_thread(
            self._session,
            user_id=self._user_id,
            thread_id=thread_id,
        )
        await self._session.commit()
        return ChatClearResponse(cleared=True, thread_id=thread_id)

    async def list_threads(self) -> list[ChatThreadSummarySchema]:
        """List non-Telegram web threads sorted newest-active first, auto-backfilling legacy threads."""
        items, backfilled = await repository.list_threads_with_stats(
            self._session,
            user_id=self._user_id,
        )
        if backfilled:
            await self._session.commit()
        return [ChatThreadSummarySchema.model_validate(item) for item in items]

    async def create_thread(
        self, payload: ChatThreadCreateRequest | None = None
    ) -> ChatThreadSummarySchema:
        """Create a dedicated multi-thread Liod conversation session for Web UI."""
        row = await repository.create_thread(
            self._session,
            user_id=self._user_id,
            title=payload.title if payload is not None else None,
        )
        await self._session.commit()
        await self._session.refresh(row)
        return ChatThreadSummarySchema(
            thread_id=row.thread_id,
            title=row.title,
            message_count=0,
            last_message_preview="",
            created_at=row.created_at,
            updated_at=row.updated_at,
        )

    async def delete_thread(self, thread_id: str) -> ChatThreadDeleteResponse:
        """Delete a web thread's messages, summaries, and metadata while keeping `user_memories` intact."""
        tid = (thread_id or "").strip()
        if not tid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="thread_id không hợp lệ.",
            )
        if tid.lower() == repository.TELEGRAM_THREAD_ID:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể xóa luồng hội thoại Telegram từ giao diện Web.",
            )
        deleted, deleted_messages = await repository.delete_thread_cascade(
            self._session,
            user_id=self._user_id,
            thread_id=tid,
        )
        await self._session.commit()
        return ChatThreadDeleteResponse(
            deleted=deleted,
            thread_id=tid,
            deleted_messages=deleted_messages,
        )

    async def send_message(
        self,
        payload: ChatSendRequest,
        *,
        memory_source: str | None = None,
    ) -> ChatTurnResponse:
        user_created_at = datetime.now(UTC)
        user_row = await repository.append_message(
            self._session,
            user_id=self._user_id,
            thread_id=payload.thread_id,
            role="user",
            content=payload.message,
            created_at=user_created_at,
        )
        await self._session.flush()

        router, telemetry, cfg = await self._build_router()
        graph = LiodAgentGraph(
            self._session,
            router,
            settings=self._settings,
            user_id=self._user_id,
            recorder=telemetry,
        )
        turn = await graph.run_turn(
            user_message=payload.message,
            thread_id=payload.thread_id,
            exclude_message_id=user_row.id,
            language=cfg.language,
            response_style=cfg.response_style,
            custom_instructions=cfg.custom_instructions,
        )

        assistant_created_at = max(
            datetime.now(UTC),
            user_created_at + timedelta(microseconds=1000),
        )
        assistant_row = await repository.append_message(
            self._session,
            user_id=self._user_id,
            thread_id=payload.thread_id,
            role="assistant",
            content=turn["answer"],
            tool_calls=turn["tool_calls"],
            approval_ids=turn["approval_ids"],
            provider=turn["provider"],
            model=turn["model"],
            latency_ms=turn["latency_ms"],
            created_at=assistant_created_at,
        )

        if not turn.get("blocked") and should_extract_long_term_memory(payload.message):
            try:
                await extract_and_upsert_memories(
                    self._session,
                    router,
                    user_id=self._user_id,
                    user_message=payload.message,
                    source_channel=memory_source or payload.thread_id,
                    recorder=telemetry,
                )
            except Exception:
                logger.debug("Post-turn long-term memory extraction skipped.", exc_info=True)

        try:
            await refresh_rolling_summary_if_needed(
                self._session,
                user_id=self._user_id,
                thread_id=payload.thread_id,
                router=router,
                recorder=telemetry,
            )
        except Exception:
            logger.debug("Post-turn rolling summary check skipped.", exc_info=True)

        await repository.touch_or_create_thread(
            self._session,
            user_id=self._user_id,
            thread_id=payload.thread_id,
            first_user_message=payload.message,
            now=assistant_created_at,
        )

        await self._session.commit()
        await self._session.refresh(user_row)
        await self._session.refresh(assistant_row)

        active_map = (
            await self._active_approvals_by_id() if turn.get("approval_ids") else {}
        )
        user_schema = self._to_message_schema(user_row, active_map)
        assistant_schema = self._to_message_schema(assistant_row, active_map)

        return ChatTurnResponse(
            thread_id=payload.thread_id,
            user_message=user_schema,
            assistant_message=assistant_schema,
            board_mutated=turn["board_mutated"],
            approval_created=turn["approval_created"],
            pending_approvals=list(assistant_schema.pending_approvals),
            tasks_created=int(turn.get("tasks_created") or 0),
            context_items_created=int(turn.get("context_items_created") or 0),
        )

    # ------------------------------------------------------------------ Long-Term User Memory CRUD

    async def list_memories(
        self, *, category: str | None = None
    ) -> list[UserMemorySchema]:
        rows = await repository.list_user_memories(
            self._session, user_id=self._user_id, category=category
        )
        return [UserMemorySchema.model_validate(r) for r in rows]

    async def upsert_memory(
        self, payload: UserMemoryUpsertRequest
    ) -> UserMemorySchema:
        router, telemetry, _cfg = await self._build_router()
        emb: list[float] | None = None
        try:
            [emb] = await router.embed(
                [payload.content],
                trace=TraceContext(
                    trace_id=new_trace_id(),
                    graph_name="liod_agent",
                    node_name="embed_manual_memory",
                ),
                recorder=telemetry,
            )
        except Exception:
            logger.debug("Manual memory embedding skipped cleanly.", exc_info=True)

        row = await repository.upsert_user_memory(
            self._session,
            user_id=self._user_id,
            category=payload.category,
            memory_key=payload.memory_key,
            content=payload.content,
            source="manual",
            confidence=payload.confidence,
            embedding=emb,
        )
        await self._session.commit()
        await self._session.refresh(row)
        return UserMemorySchema.model_validate(row)

    async def delete_memory(self, memory_id: uuid.UUID) -> UserMemoryDeleteResponse | None:
        deleted = await repository.delete_user_memory(
            self._session, user_id=self._user_id, memory_id=memory_id
        )
        await self._session.commit()
        if not deleted:
            return None
        return UserMemoryDeleteResponse(deleted=True, id=memory_id)

    async def consolidate_memories(
        self, *, now_utc: datetime | None = None
    ) -> ConsolidationResponse:
        """Archive >7d done tasks, purge >7d Trash, compact duplicate memories & update weekly habit."""
        router, telemetry, _cfg = await self._build_router()
        result = await consolidate_memory_and_lifecycle(
            self._session,
            router,
            user_id=self._user_id,
            timezone=self._settings.timezone,
            now_utc=now_utc,
            recorder=telemetry,
        )
        await self._session.commit()
        return result
