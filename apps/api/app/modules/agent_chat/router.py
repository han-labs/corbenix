"""Authenticated REST endpoints for Liod multi-turn Agent Chat (`/api/v1/agent-chat`)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.agent_chat.schemas import (
    ChatClearResponse,
    ChatHistoryResponse,
    ChatSendRequest,
    ChatTurnResponse,
)
from app.modules.agent_chat.service import AgentChatService

router = APIRouter(
    prefix="/api/v1/agent-chat",
    tags=["agent-chat"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.get("/history", response_model=ChatHistoryResponse)
async def get_agent_chat_history(
    thread_id: str = Query(default="default", max_length=128),
    limit: int = Query(default=30, ge=1, le=100),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ChatHistoryResponse:
    """Fetch recent persisted user and Liod messages in chronological order."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).get_history(thread_id=thread_id.strip() or "default", limit=limit)


@router.post("/messages", response_model=ChatTurnResponse)
async def send_agent_chat_message(
    payload: ChatSendRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ChatTurnResponse:
    """Run one multi-turn tool-calling turn with Liod and persist user + assistant turns."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).send_message(payload)


@router.delete("/history", response_model=ChatClearResponse)
async def clear_agent_chat_history(
    thread_id: str = Query(default="default", max_length=128),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ChatClearResponse:
    """Clear conversation history cleanly for the specified `thread_id`."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).clear_history(thread_id=thread_id.strip() or "default")
