"""Telemetry service: records LLM calls and computes monthly cost projection."""

import calendar
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.telemetry import LLMCallRecord
from app.modules.telemetry import repository
from app.modules.telemetry.models import AgentTrace, LlmUsageLog


@dataclass(frozen=True)
class MonthlyCost:
    month_start: datetime
    month_to_date_usd: Decimal
    projected_usd: Decimal
    budget_usd: Decimal
    over_budget: bool


class TelemetryService:
    """Implements `TelemetryRecorder`. Rows are flushed; the caller owns the commit."""

    def __init__(self, session: AsyncSession, *, user_id: uuid.UUID | None = None,
                 timezone: str | None = None, budget_usd: float | None = None):
        settings = get_settings()
        self._session = session
        self._user_id = user_id or settings.corbenix_default_user_id
        self._tz = ZoneInfo(timezone or settings.timezone)
        self._budget = Decimal(str(budget_usd if budget_usd is not None else settings.monthly_budget_usd))

    async def record_llm_call(self, record: LLMCallRecord) -> None:
        await repository.insert_call(self._session, self._user_id, record)

    async def monthly_cost(self, now_utc: datetime | None = None) -> MonthlyCost:
        """Month-to-date USD (local calendar month) and linear projection to month end."""
        now = now_utc or datetime.now(UTC)
        if now.tzinfo is None:
            raise ValueError("now_utc must be timezone-aware.")
        local = now.astimezone(self._tz)
        start_local = local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        days_in_month = calendar.monthrange(local.year, local.month)[1]
        end_local = start_local + timedelta(days=days_in_month)
        mtd = await repository.sum_cost_between(
            self._session, self._user_id, start_local.astimezone(UTC), end_local.astimezone(UTC)
        )
        elapsed_days = Decimal((local - start_local).total_seconds()) / Decimal(86400)
        elapsed_days = max(elapsed_days, Decimal("1"))  # avoid wild day-1 extrapolation
        projected = (mtd / elapsed_days * Decimal(days_in_month)).quantize(Decimal("0.000001"))
        return MonthlyCost(start_local.astimezone(UTC), mtd, projected, self._budget,
                           projected > self._budget)

    async def recent_traces(self, limit: int = 50, trace_id: str | None = None) -> list[AgentTrace]:
        return await repository.list_traces(self._session, self._user_id, limit, trace_id)

    async def paged_traces(
        self, page: int = 1, page_size: int = 15, trace_id: str | None = None
    ) -> tuple[list[AgentTrace], int]:
        total = await repository.count_traces(self._session, self._user_id, trace_id)
        rows = await repository.list_traces_paged(
            self._session, self._user_id, page=page, page_size=page_size, trace_id=trace_id
        )
        return rows, total

    async def usage_for_trace(self, trace_id: str) -> list[LlmUsageLog]:
        return await repository.list_usage(self._session, self._user_id, trace_id)
