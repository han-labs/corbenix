"""Async SQLAlchemy database engine, base models, and psycopg DSN helper."""

from collections.abc import AsyncIterator
from datetime import datetime
from typing import Any
import uuid

from sqlalchemy import DateTime, func, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.config import get_settings

_settings = get_settings()
DATABASE_URL: str = _settings.database_url
PSYCOPG_CONNECT_KWARGS: dict[str, Any] = {
    "autocommit": True,
    "prepare_threshold": 0,
}


def psycopg_dsn(database_url: str | None = None) -> str:
    """Normalize SQLAlchemy Postgres URL into a plain psycopg v3 DSN."""
    raw = (database_url if database_url is not None else get_settings().database_url).strip()
    if not raw:
        raise ValueError("Database URL must not be empty.")
    if raw.startswith("postgresql+asyncpg://"):
        return "postgresql://" + raw.removeprefix("postgresql+asyncpg://")
    if raw.startswith("postgresql+psycopg://"):
        return "postgresql://" + raw.removeprefix("postgresql+psycopg://")
    if raw.startswith("postgres://"):
        return "postgresql://" + raw.removeprefix("postgres://")
    if raw.startswith("postgresql://"):
        return raw
    raise ValueError(f"Unsupported PostgreSQL DSN scheme: {raw.split('://', 1)[0]}")


def _default_user_id() -> uuid.UUID:
    return get_settings().corbenix_default_user_id


class Base(DeclarativeBase):
    """Declarative base for all Corbenix domain ORM models."""


class TimestampUserMixin:
    """Standard UUID primary key, multi-user scope UUID, and audit timestamps."""

    id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        nullable=False,
        index=True,
        default=_default_user_id,
        server_default=text("'00000000-0000-0000-0000-000000000001'::uuid"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


engine: AsyncEngine = create_async_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db() -> AsyncIterator[AsyncSession]:
    """Yield an async database session per request."""
    async with AsyncSessionLocal() as session:
        yield session


async def check_db_health() -> tuple[bool, bool]:
    """Check Postgres connectivity and pgvector extension presence."""
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
            res = await session.execute(
                text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')")
            )
            pgvector_ok = bool(res.scalar_one())
            return True, pgvector_ok
    except Exception:
        return False, False
