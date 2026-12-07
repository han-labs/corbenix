"""Authenticated Agent Config & Connection Test REST endpoints (Contract v1.1)."""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.security import require_bearer_auth
from app.modules.agent_config.schemas import (
    AgentConfigResponse,
    AgentConfigUpdateRequest,
    SandboxTestRequest,
    SandboxTestResponse,
    TelegramTestRequest,
    TelegramTestResponse,
    TestConnectionRequest,
    TestConnectionResponse,
)
from app.modules.agent_config.service import AgentConfigService, set_telegram_reload_hook

router = APIRouter(
    prefix="/api/v1/agent-config",
    tags=["agent-config"],
    dependencies=[Depends(require_bearer_auth)],
)


@router.get("", response_model=AgentConfigResponse)
async def get_agent_config(
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AgentConfigResponse:
    """Return masked per-user Agent configuration (auto-seeding defaults from .env if missing)."""
    return await AgentConfigService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).get_config()


@router.put("", response_model=AgentConfigResponse)
async def update_agent_config(
    payload: AgentConfigUpdateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AgentConfigResponse:
    """Update Agent routing, backup failover list, and assistant thresholds."""
    return await AgentConfigService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).update_config(payload)


@router.post("/test-connection", response_model=TestConnectionResponse)
async def test_agent_connection(
    payload: TestConnectionRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TestConnectionResponse:
    """Test a primary, backup, STT, or embedding provider connection with provided or stored key."""
    return await AgentConfigService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).test_connection(payload)


@router.post("/sandbox-test", response_model=SandboxTestResponse)
async def run_agent_sandbox_test(
    payload: SandboxTestRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SandboxTestResponse:
    """Run a quick 1-turn interactive test through active saved AgentConfig + failover."""
    return await AgentConfigService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).run_sandbox_test(payload)


@router.post("/test-telegram", response_model=TelegramTestResponse)
async def test_agent_telegram(
    payload: TelegramTestRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TelegramTestResponse:
    """Verify Telegram bot token via `getMe` without ever exposing raw token text."""
    return await AgentConfigService(
        session, settings=settings, user_id=settings.corbenix_default_user_id
    ).test_telegram(payload)
