"""Repository for persisted `agent_configs` rows (own module table only)."""

import uuid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agent_config.models import AgentConfig


async def get_by_user(session: AsyncSession, user_id: uuid.UUID) -> AgentConfig | None:
    stmt = select(AgentConfig).where(AgentConfig.user_id == user_id)
    return (await session.execute(stmt)).scalar_one_or_none()


async def create_config(session: AsyncSession, config: AgentConfig) -> AgentConfig:
    session.add(config)
    try:
        await session.flush()
        return config
    except IntegrityError:
        await session.rollback()
        existing = await get_by_user(session, config.user_id)
        if existing is not None:
            return existing
        raise
