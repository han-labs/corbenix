"""FastAPI Modular Monolith entrypoint for Corbenix."""

from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import agent_routers, core_routers
from app.config import get_settings
from app.core.db import check_db_health, engine
from app.core.logging_config import configure_logging
from app.modules.agent_chat import models as _agent_chat_models  # noqa: F401
from app.modules.agent_chat.models import AgentChatThread as _AgentChatThread  # noqa: F401
from app.modules.agent_config import models as _agent_config_models  # noqa: F401
from app.modules.approvals import models as _approvals_models  # noqa: F401
from app.modules.digest import models as _digest_models  # noqa: F401
from app.modules.inbox import models as _inbox_models  # noqa: F401
from app.modules.memory import models as _memory_models  # noqa: F401
from app.modules.planning import models as _planning_models  # noqa: F401
from app.modules.telemetry import models as _telemetry_models  # noqa: F401
from app.modules.watchdog import models as _watchdog_models  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Compose extensible core and agent lifespans without cross-wave merge conflicts."""
    async with AsyncExitStack() as stack:
        await stack.enter_async_context(core_routers.register_core_lifespan(app))
        await stack.enter_async_context(agent_routers.register_agent_lifespan(app))
        try:
            yield
        finally:
            await engine.dispose()


def create_app() -> FastAPI:
    """Construct and configure the Corbenix FastAPI application."""
    configure_logging()
    settings = get_settings()
    app = FastAPI(
        title="Corbenix API",
        version=settings.app_version,
        description="Corbenix - Personal Work Sanctuary",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/v1/health", tags=["health"])
    async def health() -> JSONResponse:
        """Public health endpoint checking Postgres connectivity and pgvector availability."""
        db_ok, pgvector_ok = await check_db_health()
        payload = {
            "status": "ok" if (db_ok and pgvector_ok) else "degraded",
            "db": "ok" if db_ok else "error",
            "pgvector": pgvector_ok,
            "version": settings.app_version,
        }
        code = status.HTTP_200_OK if (db_ok and pgvector_ok) else status.HTTP_503_SERVICE_UNAVAILABLE
        return JSONResponse(status_code=code, content=payload)

    core_routers.register(app)
    agent_routers.register(app)
    return app


app = create_app()
