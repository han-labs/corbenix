"""Public service orchestrating persistent Liod multi-turn chat sessions."""

from datetime import UTC, datetime, timedelta
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import LLMRouter
from app.modules.agent_chat import repository
from app.modules.agent_chat.graph import LiodAgentGraph
from app.modules.agent_chat.schemas import (
    ChatClearResponse,
    ChatHistoryResponse,
    ChatMessageSchema,
    ChatSendRequest,
    ChatTurnResponse,
)
from app.modules.agent_config.service import AgentConfigService
from app.modules.telemetry.service import TelemetryService


class AgentChatService:
    """Manages Liod conversation history, active LLM runtime routing, and graph turns."""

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

    async def get_history(
        self, *, thread_id: str = "default", limit: int = 30
    ) -> ChatHistoryResponse:
        rows = await repository.list_messages(
            self._session,
            user_id=self._user_id,
            thread_id=thread_id,
            limit=limit,
        )
        return ChatHistoryResponse(
            thread_id=thread_id,
            messages=[ChatMessageSchema.model_validate(r) for r in rows],
        )

    async def clear_history(self, *, thread_id: str = "default") -> ChatClearResponse:
        await repository.clear_thread(
            self._session,
            user_id=self._user_id,
            thread_id=thread_id,
        )
        await self._session.commit()
        return ChatClearResponse(cleared=True, thread_id=thread_id)

    async def send_message(self, payload: ChatSendRequest) -> ChatTurnResponse:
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
        await self._session.commit()
        await self._session.refresh(user_row)
        await self._session.refresh(assistant_row)

        return ChatTurnResponse(
            thread_id=payload.thread_id,
            user_message=ChatMessageSchema.model_validate(user_row),
            assistant_message=ChatMessageSchema.model_validate(assistant_row),
            board_mutated=turn["board_mutated"],
            approval_created=turn["approval_created"],
        )
