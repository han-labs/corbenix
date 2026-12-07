"""Digest service: daily feed browsing, AI sources whitelist, RSS refresh + Maker–Critic curation, 3d purge."""

from datetime import UTC, date, datetime, timedelta
import logging
import uuid
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.llm_router import LLMRouter, LLMRouterError
from app.core.telemetry import TraceContext
from app.modules.agent_config.service import AgentConfigService
from app.modules.digest import fetcher, repository
from app.modules.digest.curator_graph import DigestCuratorGraph, published_date_from_state
from app.modules.digest.schemas import (
    DigestCreateRequest,
    DigestFeedResponse,
    DigestItemSchema,
    DigestRefreshResponse,
    DigestSourceCreateRequest,
    DigestSourceSchema,
    DigestSourceUpdateRequest,
)
from app.modules.telemetry.service import TelemetryService

logger = logging.getLogger(__name__)

DIGEST_RETENTION_DAYS = 3
VECTOR_DEDUP_THRESHOLD = 0.90

DEFAULT_AI_SOURCES: tuple[dict[str, str], ...] = (
    {
        "name": "Simon Willison's AI Weblog",
        "feed_url": "https://simonwillison.net/atom/everything/",
        "source_type": "blog",
    },
    {
        "name": "Hugging Face Blog",
        "feed_url": "https://huggingface.co/blog/feed.xml",
        "source_type": "blog",
    },
    {
        "name": "Google AI & DeepMind",
        "feed_url": "https://blog.google/technology/ai/rss/",
        "source_type": "blog",
    },
    {
        "name": "OpenAI News",
        "feed_url": "https://openai.com/news/rss.xml",
        "source_type": "blog",
    },
    {
        "name": "LangChain Engineering",
        "feed_url": "https://blog.langchain.dev/rss/",
        "source_type": "blog",
    },
    {
        "name": "Lil'Log (AI Research)",
        "feed_url": "https://lilianweng.github.io/index.xml",
        "source_type": "blog",
    },
)


class DigestService:
    """Manages daily tech digest feed, AI RSS whitelist, bookmarking, and 3-day cleanup."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        settings: Settings | None = None,
        user_id: uuid.UUID | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._session = session
        self._user_id = user_id or self._settings.corbenix_default_user_id
        self._tz = ZoneInfo(self._settings.timezone)

    def _today_vn(self, now_utc: datetime | None = None) -> date:
        now = now_utc or datetime.now(UTC)
        if now.tzinfo is None:
            now = now.replace(tzinfo=UTC)
        return now.astimezone(self._tz).date()

    async def create_item(
        self, payload: DigestCreateRequest, *, now_utc: datetime | None = None
    ) -> DigestItemSchema:
        pub_date = payload.published_date or self._today_vn(now_utc)
        row = await repository.upsert_item(
            self._session,
            user_id=self._user_id,
            title=payload.title,
            source_name=payload.source_name,
            source_url=payload.source_url,
            category=payload.category,
            published_date=pub_date,
            summary=payload.summary,
            key_takeaways=payload.key_takeaways,
            reader_content=payload.reader_content or payload.summary,
            citation_grounded=payload.citation_grounded,
            is_saved=payload.is_saved,
            is_read=payload.is_read,
        )
        await self._session.commit()
        await self._session.refresh(row)
        return DigestItemSchema.model_validate(row)

    async def get_feed(
        self,
        *,
        target_date: date | None = None,
        saved_only: bool = False,
        now_utc: datetime | None = None,
        retention_days: int = DIGEST_RETENTION_DAYS,
    ) -> DigestFeedResponse:
        today_vn = self._today_vn(now_utc)
        window_days = max(1, retention_days)
        min_date = today_vn - timedelta(days=window_days - 1)
        avail_dates = await repository.list_available_dates(self._session, self._user_id, min_date)
        saved_count = await repository.count_saved(self._session, self._user_id)

        if saved_only:
            rows = await repository.list_saved(self._session, self._user_id)
            selected: str | None = None
        else:
            resolved_date = target_date or (
                avail_dates[0]
                if avail_dates
                else await repository.latest_published_date(self._session, self._user_id)
            )
            selected = resolved_date.isoformat() if resolved_date is not None else None
            rows = (
                await repository.list_by_date(self._session, self._user_id, resolved_date)
                if resolved_date is not None
                else []
            )

        return DigestFeedResponse(
            items=[DigestItemSchema.model_validate(r) for r in rows],
            selected_date=selected,
            available_dates=[d.isoformat() for d in avail_dates],
            saved_count=saved_count,
            retention_days=retention_days,
        )

    async def toggle_save(self, item_id: uuid.UUID) -> DigestItemSchema | None:
        row = await repository.get_by_id(self._session, self._user_id, item_id)
        if row is None:
            return None
        row.is_saved = not row.is_saved
        await self._session.commit()
        await self._session.refresh(row)
        return DigestItemSchema.model_validate(row)

    async def mark_read(self, item_id: uuid.UUID) -> DigestItemSchema | None:
        row = await repository.get_by_id(self._session, self._user_id, item_id)
        if row is None:
            return None
        row.is_read = True
        await self._session.commit()
        await self._session.refresh(row)
        return DigestItemSchema.model_validate(row)

    @staticmethod
    async def purge_expired_unsaved(
        session: AsyncSession,
        *,
        retention_days: int = DIGEST_RETENTION_DAYS,
        timezone: str = "Asia/Ho_Chi_Minh",
        now_utc: datetime | None = None,
        user_id: uuid.UUID | None = None,
    ) -> int:
        """Delete unsaved digest entries older than `retention_days`; saved items are preserved forever."""
        now = now_utc or datetime.now(UTC)
        if now.tzinfo is None:
            now = now.replace(tzinfo=UTC)
        today_vn = now.astimezone(ZoneInfo(timezone)).date()
        window_days = max(1, retention_days)
        cutoff_date = today_vn - timedelta(days=window_days - 1)
        deleted = await repository.purge_unsaved_before(session, cutoff_date, user_id=user_id)
        await session.commit()
        return deleted

    # ------------------------------------------------------------------ Whitelist Sources & AI Curation

    async def ensure_seeded_sources(self) -> list[DigestSourceSchema]:
        if await repository.count_sources(self._session, self._user_id) == 0:
            for item in DEFAULT_AI_SOURCES:
                await repository.upsert_source(
                    self._session,
                    user_id=self._user_id,
                    name=item["name"],
                    feed_url=item["feed_url"],
                    source_type=item["source_type"],
                    enabled=True,
                )
            await self._session.commit()
        rows = await repository.list_sources(self._session, self._user_id)
        return [DigestSourceSchema.model_validate(r) for r in rows]

    async def list_sources(self) -> list[DigestSourceSchema]:
        return await self.ensure_seeded_sources()

    async def create_source(self, payload: DigestSourceCreateRequest) -> DigestSourceSchema:
        row = await repository.upsert_source(
            self._session,
            user_id=self._user_id,
            name=payload.name,
            feed_url=payload.feed_url,
            source_type=payload.source_type,
            enabled=payload.enabled,
        )
        await self._session.commit()
        await self._session.refresh(row)
        return DigestSourceSchema.model_validate(row)

    async def update_source(
        self, source_id: uuid.UUID, payload: DigestSourceUpdateRequest
    ) -> DigestSourceSchema | None:
        row = await repository.get_source(self._session, self._user_id, source_id)
        if row is None:
            return None
        fields = payload.model_fields_set
        if "name" in fields and payload.name is not None:
            row.name = payload.name
        if "source_type" in fields and payload.source_type is not None:
            row.source_type = payload.source_type
        if "enabled" in fields and payload.enabled is not None:
            row.enabled = payload.enabled
        await self._session.commit()
        await self._session.refresh(row)
        return DigestSourceSchema.model_validate(row)

    async def delete_source(self, source_id: uuid.UUID) -> bool:
        deleted = await repository.delete_source(self._session, self._user_id, source_id)
        await self._session.commit()
        return deleted

    async def refresh_from_sources(
        self,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        max_items_per_source: int = 5,
        now_utc: datetime | None = None,
        router: LLMRouter | None = None,
    ) -> DigestRefreshResponse:
        """Fetch enabled AI RSS feeds, deduplicate (URL + vector), run Maker–Critic, save grounded."""
        now = now_utc or datetime.now(UTC)
        if now.tzinfo is None:
            now = now.replace(tzinfo=UTC)
        today_vn = self._today_vn(now)
        min_date = today_vn - timedelta(days=DIGEST_RETENTION_DAYS - 1)

        await self.ensure_seeded_sources()
        enabled_sources = await repository.list_sources(
            self._session, self._user_id, enabled_only=True
        )

        telemetry = TelemetryService(
            self._session, user_id=self._user_id, timezone=self._settings.timezone
        )
        if router is None:
            runtime_cfg = await AgentConfigService(
                self._session, settings=self._settings, user_id=self._user_id
            ).build_runtime_llm_config()
            llm_router = LLMRouter.from_runtime_config(runtime_cfg, recorder=telemetry)
        else:
            llm_router = router

        curator = DigestCuratorGraph(llm_router, recorder=telemetry, max_revisions=1)

        seen_norm_urls = {
            norm
            for raw_url in await repository.list_source_urls(self._session, self._user_id)
            if (norm := fetcher.normalize_url(raw_url)) is not None
        }

        fetched_count = 0
        deduped_count = 0
        drama_count = 0
        rejected_count = 0
        published_rows = []
        errors: list[str] = []

        for source in enabled_sources:
            try:
                candidates = await fetcher.fetch_feed(
                    source.feed_url,
                    source_name=source.name,
                    max_items=max_items_per_source,
                    timezone=self._settings.timezone,
                    now_utc=now,
                    transport=transport,
                )
                await repository.touch_source_fetched(self._session, source, now)
            except (httpx.HTTPError, ValueError, Exception) as exc:
                msg = f"{source.name}: {type(exc).__name__}"
                logger.warning("Digest feed fetch failed for %s (%s)", source.feed_url, msg)
                errors.append(msg)
                continue

            for article in candidates:
                fetched_count += 1
                norm_url = fetcher.normalize_url(article.source_url)
                if norm_url is None or norm_url in seen_norm_urls:
                    deduped_count += 1
                    continue

                try:
                    [vec] = await llm_router.embed(
                        [f"{article.title}\n{article.raw_content[:1200]}"],
                        trace=TraceContext(graph_name="digest", node_name="embed_article"),
                        recorder=telemetry,
                    )
                except Exception as exc:
                    errors.append(f"{source.name} embed: {type(exc).__name__}")
                    continue

                max_sim = await repository.max_cosine_similarity_in_window(
                    self._session, self._user_id, vec, min_date
                )
                if max_sim >= VECTOR_DEDUP_THRESHOLD:
                    deduped_count += 1
                    continue

                try:
                    outcome = await curator.curate_article(article)
                except LLMRouterError as exc:
                    errors.append(f"{source.name} curate: {type(exc).__name__}")
                    continue

                if outcome.get("is_drama"):
                    drama_count += 1
                    continue
                if not outcome.get("approved") or not outcome.get("draft"):
                    rejected_count += 1
                    continue

                draft = outcome["draft"]
                pub_day = published_date_from_state(outcome, article.published_date)
                row = await repository.upsert_item(
                    self._session,
                    user_id=self._user_id,
                    title=str(draft["title"]),
                    source_name=article.source_name,
                    source_url=article.source_url,
                    category=str(draft["category"]),
                    published_date=pub_day,
                    summary=str(draft["summary"]),
                    key_takeaways=list(draft["key_takeaways"]),
                    reader_content=str(draft["reader_content"]),
                    embedding=vec,
                    citation_grounded=True,
                )
                seen_norm_urls.add(norm_url)
                published_rows.append(row)

        await self._session.commit()
        for r in published_rows:
            await self._session.refresh(r)

        return DigestRefreshResponse(
            sources_checked=len(enabled_sources),
            fetched=fetched_count,
            deduped=deduped_count,
            drama_filtered=drama_count,
            rejected_ungrounded=rejected_count,
            published=len(published_rows),
            items=[DigestItemSchema.model_validate(r) for r in published_rows],
            errors=errors,
        )
