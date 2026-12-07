"""Agent, channel router, LangGraph checkpointer, and maintenance hook wiring (T-004)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging
from typing import Any
import uuid

from fastapi import FastAPI
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

from app import core_routers, scheduler
from app.channels.telegram_bot import CorbenixTelegramBot
from app.config import Settings, get_settings
from app.core.db import AsyncSessionLocal
from app.modules.agent_chat import (
    AgentChatService,
    router as agent_chat_router,
    set_approval_notifier as set_agent_chat_approval_notifier,
    set_telegram_note_sender,
)
from app.modules.agent_config.router import (
    router as agent_config_router,
    set_telegram_reload_hook,
)
from app.modules.approvals.models import PendingApproval
from app.modules.approvals.router import router as approvals_router
from app.modules.approvals.service import (
    ApprovalService,
    provide_pending_approvals_for_dashboard,
    set_graph_resumer,
)
from app.modules.digest.router import router as digest_router
from app.modules.digest.service import DigestService
from app.modules.inbox import media_service
from app.modules.inbox.graph import (
    InboxGraph,
    build_checkpointer_pool,
    set_approval_notifier,
)
from app.modules.inbox.router import router as inbox_router
from app.modules.mcp import (
    router as mcp_router,
    set_approval_notifier as set_mcp_approval_notifier,
    set_progress_reporter,
)
from app.modules.planning.router import (
    delete_task as delete_planning_task,
    update_task as update_planning_task,
)
from app.modules.planning.schemas import TaskUpdateRequest
from app.modules.watchdog.schemas import WatchdogEventInput
from app.modules.watchdog.service import WatchdogService

logger = logging.getLogger(__name__)

_runtime_checkpointer: AsyncPostgresSaver | None = None


async def _resume_approval_graph(
    approval: PendingApproval,
    decision: str,
    source: str,
    settings: Settings,
) -> None:
    """Resume paused LangGraph threads or apply approved MCP / Liod HITL proposals."""
    if approval.thread_id.startswith(("mcp-", "liod-")):
        if decision != "approved" or approval.target_task_id is None:
            return
        scoped_settings = (
            settings
            if settings.corbenix_default_user_id == approval.user_id
            else settings.model_copy(update={"corbenix_default_user_id": approval.user_id})
        )
        async with AsyncSessionLocal() as session:
            if approval.action_type == "delete_task":
                await delete_planning_task(
                    approval.target_task_id,
                    session=session,
                    settings=scoped_settings,
                )
            else:
                raw_payload = dict(approval.proposed_payload or {})
                allowed_keys = ("title", "due_at", "status", "life_area")
                update_fields = {k: raw_payload[k] for k in allowed_keys if k in raw_payload}
                if update_fields:
                    await update_planning_task(
                        approval.target_task_id,
                        TaskUpdateRequest.model_validate(update_fields),
                        session=session,
                        settings=scoped_settings,
                    )
        return

    await InboxGraph(settings=settings).resume_approval(
        thread_id=approval.thread_id,
        approval_id=approval.id,
        decision=decision,
        source=source,
        checkpointer=_runtime_checkpointer,
    )


async def _run_hourly_approval_expiry() -> None:
    async with AsyncSessionLocal() as session:
        expired = await ApprovalService.expire_stale_approvals(session)
        if expired:
            logger.info("Expired %d stale pending approval(s).", expired)


async def _run_daily_audio_purge() -> None:
    settings = get_settings()
    async with AsyncSessionLocal() as session:
        purged = await media_service.purge_expired_audio(session, settings=settings)
        await session.commit()
        if purged:
            logger.info("Purged %d expired raw audio file(s).", purged)


async def _run_daily_digest_purge() -> None:
    settings = get_settings()
    async with AsyncSessionLocal() as session:
        purged = await DigestService.purge_expired_unsaved(
            session, timezone=settings.timezone
        )
        if purged:
            logger.info("Purged %d expired unsaved digest item(s).", purged)


async def _run_daily_ai_digest_refresh() -> None:
    settings = get_settings()
    try:
        async with AsyncSessionLocal() as session:
            summary = await DigestService(
                session, settings=settings, user_id=settings.corbenix_default_user_id
            ).refresh_from_sources()
            logger.info(
                "Scheduled AI digest refresh checked %d sources, published %d, errors=%d.",
                summary.sources_checked,
                summary.published,
                len(summary.errors),
            )
    except Exception:
        logger.exception("Scheduled AI digest refresh failed gracefully.")


async def _run_nightly_memory_and_lifecycle() -> None:
    settings = get_settings()
    try:
        async with AsyncSessionLocal() as session:
            summary = await AgentChatService(
                session, settings=settings, user_id=settings.corbenix_default_user_id
            ).consolidate_memories()
            logger.info(
                "Nightly lifecycle & memory consolidation: archived=%d purged=%d deduped=%d weekly=%s.",
                summary.archived_done_count,
                summary.purged_trash_count,
                summary.memories_deduped,
                summary.weekly_insight_updated,
            )
    except Exception:
        logger.exception("Nightly memory & lifecycle consolidation failed gracefully.")


async def _report_mcp_agent_progress(event: dict[str, Any]) -> dict[str, Any]:
    """Bridge MCP `report_agent_progress` events into WatchdogService (DB + WS + Telegram)."""
    settings = get_settings()
    raw_uid = event.get("user_id")
    try:
        target_uid = uuid.UUID(str(raw_uid)) if raw_uid else settings.corbenix_default_user_id
    except ValueError:
        target_uid = settings.corbenix_default_user_id

    payload = WatchdogEventInput(
        tool_name=str(event["tool_name"]),
        session_key=str(event["session_key"]),
        project_name=event.get("project_name"),
        status=event["status"],
        summary=event.get("summary"),
    )
    async with AsyncSessionLocal() as session:
        res = await WatchdogService(session, user_id=target_uid).record_event(payload)
    return {
        "session_key": res.session.session_key,
        "status": res.session.status,
        "notified": res.notified,
        "alert_text": res.alert_text,
    }


def register(app: FastAPI) -> None:
    """Register Inbox, Approvals, AgentConfig, AgentChat, Digest & MCP routers and wire hooks."""
    app.include_router(inbox_router)
    app.include_router(approvals_router)
    app.include_router(agent_config_router)
    app.include_router(agent_chat_router)
    app.include_router(digest_router)
    app.include_router(mcp_router)
    set_graph_resumer(_resume_approval_graph)
    set_progress_reporter(_report_mcp_agent_progress)
    if hasattr(core_routers, "set_pending_approvals_provider"):
        core_routers.set_pending_approvals_provider(provide_pending_approvals_for_dashboard)


def _bind_telegram_notifiers(bot: CorbenixTelegramBot | None) -> None:
    if bot is None:
        set_approval_notifier(None)
        set_mcp_approval_notifier(None)
        set_agent_chat_approval_notifier(None)
        set_telegram_note_sender(None)
        if hasattr(core_routers, "set_rhythm_notifier"):
            core_routers.set_rhythm_notifier(None)
        if hasattr(core_routers, "set_watchdog_notifier"):
            core_routers.set_watchdog_notifier(None)
        return
    set_approval_notifier(bot.send_approval_prompt)
    set_mcp_approval_notifier(bot.send_approval_prompt)
    set_agent_chat_approval_notifier(bot.send_approval_prompt)

    async def _send_telegram_relay_note(text: str) -> bool:
        chat_id = await bot._resolve_alert_chat_id()
        if not bot._running or chat_id is None:
            return False
        await bot.send_rhythm_message("relay", text)
        return True

    set_telegram_note_sender(_send_telegram_relay_note)
    if hasattr(core_routers, "set_rhythm_notifier"):
        core_routers.set_rhythm_notifier(bot.send_rhythm_message)
    if hasattr(core_routers, "set_watchdog_notifier"):
        core_routers.set_watchdog_notifier(bot.send_watchdog_alert)


@asynccontextmanager
async def register_agent_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage LangGraph AsyncPostgresSaver pool, maintenance sweeps, and Telegram polling."""
    global _runtime_checkpointer
    settings_override = app.dependency_overrides.get(get_settings)
    settings = settings_override() if settings_override is not None else get_settings()

    pool = build_checkpointer_pool(settings.database_url)
    await pool.open()
    checkpointer = AsyncPostgresSaver(pool)
    await checkpointer.setup()

    _runtime_checkpointer = checkpointer
    app.state.checkpointer_pool = pool
    app.state.checkpointer = checkpointer

    if hasattr(scheduler, "register_maintenance_job"):
        scheduler.register_maintenance_job(
            "hourly_approval_expiry",
            _run_hourly_approval_expiry,
            {"trigger": "interval", "hours": 1},
        )
        scheduler.register_maintenance_job(
            "daily_audio_purge",
            _run_daily_audio_purge,
            {"hour": 3, "minute": 30},
        )
        scheduler.register_maintenance_job(
            "daily_digest_purge",
            _run_daily_digest_purge,
            {"hour": 3, "minute": 45},
        )
        scheduler.register_maintenance_job(
            "daily_ai_digest_refresh",
            _run_daily_ai_digest_refresh,
            {"hour": settings.digest_hour, "minute": settings.digest_minute},
        )
        scheduler.register_maintenance_job(
            "nightly_memory_and_lifecycle",
            _run_nightly_memory_and_lifecycle,
            {"hour": 2, "minute": 0},
        )

    bot = CorbenixTelegramBot(
        settings,
        session_factory=AsyncSessionLocal,
        checkpointer=checkpointer,
    )
    notifiers_bound = False

    async def _reload_telegram_bot() -> bool:
        nonlocal notifiers_bound
        started = await bot.reload()
        if started:
            _bind_telegram_notifiers(bot)
            notifiers_bound = True
        elif notifiers_bound:
            _bind_telegram_notifiers(None)
            notifiers_bound = False
        return started

    set_telegram_reload_hook(_reload_telegram_bot)

    started_bot = await bot.start()
    if started_bot:
        _bind_telegram_notifiers(bot)
        notifiers_bound = True
    app.state.telegram_bot = bot

    try:
        yield
    finally:
        set_telegram_reload_hook(None)
        if notifiers_bound:
            _bind_telegram_notifiers(None)
        await bot.stop()
        app.state.telegram_bot = None

        if hasattr(scheduler, "unregister_maintenance_job"):
            scheduler.unregister_maintenance_job("hourly_approval_expiry")
            scheduler.unregister_maintenance_job("daily_audio_purge")
            scheduler.unregister_maintenance_job("daily_digest_purge")
            scheduler.unregister_maintenance_job("daily_ai_digest_refresh")
            scheduler.unregister_maintenance_job("nightly_memory_and_lifecycle")

        _runtime_checkpointer = None
        app.state.checkpointer = None
        app.state.checkpointer_pool = None
        await pool.close()
