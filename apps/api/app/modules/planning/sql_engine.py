"""Deterministic planning SQL (no LLM involvement).

Tier-1 order (strict total order):
  tier1_pinned_at DESC NULLS LAST -> overdue -> important & due within 48h
  -> due_at ASC NULLS LAST -> is_important DESC -> created_at ASC -> id ASC
All time comparisons use an injected `now`; never the database clock.
"""

from sqlalchemy import DateTime, Integer, String, bindparam, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

SOON_HOURS = 48

_NOW = bindparam("now", type_=DateTime(timezone=True))
_USER = bindparam("user_id", type_=PG_UUID(as_uuid=True))

RANKED_OPEN_TASKS = text(
    f"""
    SELECT
        t.id, t.title, t.description, t.life_area, t.status, t.due_at, t.is_important,
        t.tier1_pinned_at, t.inbox_unreviewed, t.first_step, t.raw_inbox_id,
        t.created_at, t.last_touched_at,
        (t.due_at IS NOT NULL AND t.due_at < :now) AS is_overdue,
        (t.is_important AND t.due_at IS NOT NULL AND t.due_at >= :now
            AND t.due_at <= :now + make_interval(hours => {SOON_HOURS})) AS is_important_soon,
        (t.tier1_pinned_at IS NOT NULL OR t.is_important
            OR (t.due_at IS NOT NULL AND t.due_at <= :now + make_interval(hours => {SOON_HOURS})))
            AS is_urgent
    FROM tasks t
    WHERE t.user_id = :user_id AND t.status IN ('open', 'in_progress') AND t.deleted_at IS NULL
    ORDER BY t.tier1_pinned_at DESC NULLS LAST,
             is_overdue DESC,
             is_important_soon DESC,
             t.due_at ASC NULLS LAST,
             t.is_important DESC,
             t.created_at ASC,
             t.id ASC
    """
).bindparams(_NOW, _USER)

OVERLOAD_DAYS = text(
    """
    SELECT (t.due_at AT TIME ZONE :tz)::date AS due_date,
           count(*) AS task_count,
           array_agg(t.id ORDER BY t.due_at, t.id) AS task_ids
    FROM tasks t
    WHERE t.user_id = :user_id AND t.status IN ('open', 'in_progress')
      AND t.due_at IS NOT NULL AND t.deleted_at IS NULL
    GROUP BY 1
    HAVING count(*) >= :threshold
    ORDER BY 1
    """
).bindparams(
    bindparam("tz", type_=String), _USER, bindparam("threshold", type_=Integer)
)

STALE_TASKS = text(
    """
    SELECT t.id, t.title, t.life_area, t.due_at, t.is_important, t.created_at, t.last_touched_at
    FROM tasks t
    WHERE t.user_id = :user_id AND t.status IN ('open', 'in_progress')
      AND t.deleted_at IS NULL
      AND t.last_touched_at < :now - make_interval(days => :days)
    ORDER BY t.last_touched_at ASC, t.id ASC
    """
).bindparams(_NOW, _USER, bindparam("days", type_=Integer))

COMPLETED_BETWEEN = text(
    """
    SELECT count(*) FROM tasks t
    WHERE t.user_id = :user_id AND t.status = 'done' AND t.deleted_at IS NULL
      AND t.completed_at >= :start AND t.completed_at < :end
    """
).bindparams(
    _USER,
    bindparam("start", type_=DateTime(timezone=True)),
    bindparam("end", type_=DateTime(timezone=True)),
)
