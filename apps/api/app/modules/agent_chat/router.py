"""Authenticated REST endpoints for Liod multi-turn chat & Long-Term User Memories."""

import uuid

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.agent_chat.schemas import (
    ChatClearResponse,
    ChatHistoryResponse,
    ChatSendRequest,
    ChatThreadCreateRequest,
    ChatThreadDeleteResponse,
    ChatThreadSummarySchema,
    ChatTurnResponse,
    ConsolidationResponse,
    MemoryCategoryLiteral,
    UserMemoryDeleteResponse,
    UserMemorySchema,
    UserMemoryUpsertRequest,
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
    """Clear conversation history & rolling summary cleanly for the specified `thread_id`."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).clear_history(thread_id=thread_id.strip() or "default")


@router.get("/threads", response_model=list[ChatThreadSummarySchema])
async def list_agent_chat_threads(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[ChatThreadSummarySchema]:
    """List multi-thread Web Liod conversations ordered by latest activity (`updated_at DESC`)."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).list_threads()


@router.post(
    "/threads",
    response_model=ChatThreadSummarySchema,
    status_code=status.HTTP_201_CREATED,
)
async def create_agent_chat_thread(
    payload: ChatThreadCreateRequest | None = Body(default=None),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ChatThreadSummarySchema:
    """Create a fresh Web Liod conversation thread sharing global `user_memories`."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).create_thread(payload)


@router.delete("/threads/{thread_id}", response_model=ChatThreadDeleteResponse)
async def delete_agent_chat_thread(
    thread_id: str,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ChatThreadDeleteResponse:
    """Delete a Web chat thread and its turns while preserving shared long-term memories."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).delete_thread(thread_id)


@router.get("/memories", response_model=list[UserMemorySchema])
async def list_agent_memories(
    category: MemoryCategoryLiteral | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[UserMemorySchema]:
    """List durable long-term user memories extracted across Web and Telegram or saved manually."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).list_memories(category=category)


@router.post("/memories", response_model=UserMemorySchema, status_code=status.HTTP_201_CREATED)
async def upsert_agent_memory(
    payload: UserMemoryUpsertRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserMemorySchema:
    """Create or update a durable user memory entry keyed by `memory_key`."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).upsert_memory(payload)


@router.delete("/memories/{memory_id}", response_model=UserMemoryDeleteResponse)
async def delete_agent_memory(
    memory_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserMemoryDeleteResponse:
    """Delete a durable user memory by ID."""
    out = await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).delete_memory(memory_id)
    if out is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy ghi nhớ.")
    return out


@router.post("/memories/consolidate", response_model=ConsolidationResponse)
async def consolidate_agent_memories(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ConsolidationResponse:
    """Run lifecycle maintenance (>7d done archive, >7d Trash purge) and LTM consolidation."""
    return await AgentChatService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).consolidate_memories()
