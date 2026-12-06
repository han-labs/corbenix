"""Shared pytest fixtures for Corbenix unit and integration tests."""

from collections.abc import AsyncIterator
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import NullPool
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import get_settings
from app.core.db import engine as app_engine
from app.main import app as fastapi_app
from app.modules.agent_config import models as _agent_config_models  # noqa: F401
from app.modules.approvals import models as _approvals_models  # noqa: F401
from app.modules.digest import models as _digest_models  # noqa: F401
from app.modules.inbox import models as _inbox_models  # noqa: F401
from app.modules.memory import models as _memory_models  # noqa: F401
from app.modules.planning import models as _planning_models  # noqa: F401
from app.modules.telemetry import models as _telemetry_models  # noqa: F401
from app.modules.watchdog import models as _watchdog_models  # noqa: F401


@pytest.fixture(autouse=True)
async def _dispose_app_engine_after_test() -> AsyncIterator[None]:
    """Prevent asyncpg connection pool reuse across per-test event loops."""
    yield
    await app_engine.dispose()


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    """Async HTTPX client mounted against the FastAPI ASGI app."""
    transport = ASGITransport(app=fastapi_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        yield async_client


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    """Disposable NullPool async DB session bound to the current test's event loop."""
    settings = get_settings()
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    async with session_factory() as session:
        try:
            yield session
        finally:
            await session.rollback()
    await test_engine.dispose()
