"""Authenticated Memory / Document RAG REST endpoints matching Contract v3.0."""

import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.db import get_db
from app.core.llm_router import LLMRouter
from app.core.security import require_bearer_auth
from app.modules.agent_config.service import AgentConfigService
from app.modules.memory.doc_parser import (
    DEFAULT_CHUNK_OVERLAP_CHARS,
    DEFAULT_CHUNK_SIZE_CHARS,
    MAX_DOCUMENT_BYTES,
    DocumentParseError,
)
from app.modules.memory.models import ContextItem
from app.modules.memory.schemas import (
    ContextAskRequest,
    ContextAskResponse,
    ContextCitationSchema,
    ContextItemCreateRequest,
    ContextItemSchema,
    DocumentUploadResponse,
    LifeAreaLiteral,
    TokenBudgetStatsSchema,
)
from app.modules.memory.service import MemoryService
from app.modules.telemetry.service import TelemetryService

router = APIRouter(
    prefix="/api/v1/context-items",
    tags=["memory"],
    dependencies=[Depends(require_bearer_auth)],
)


async def _build_memory_service(
    session: AsyncSession,
    settings: Settings,
    user_id: uuid.UUID,
) -> tuple[MemoryService, TelemetryService]:
    telemetry = TelemetryService(session, user_id=user_id)
    runtime_cfg = await AgentConfigService(
        session, settings=settings, user_id=user_id
    ).build_runtime_llm_config()
    llm_router = LLMRouter.from_runtime_config(runtime_cfg, recorder=telemetry)
    return MemoryService(session, llm_router, user_id=user_id), telemetry


def _to_item_schema(item: ContextItem, score: float | None = None) -> ContextItemSchema:
    return ContextItemSchema(
        id=item.id,
        raw_inbox_id=item.raw_inbox_id,
        task_id=item.task_id,
        title=item.title,
        content=item.content,
        source_url=item.source_url,
        life_area=item.life_area,  # type: ignore[arg-type]
        score=score,
        created_at=item.created_at,
    )


@router.post("", response_model=ContextItemSchema, status_code=status.HTTP_201_CREATED)
async def create_context_item(
    payload: ContextItemCreateRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ContextItemSchema:
    """Create a context item with a 768-d embedding for hybrid retrieval."""
    user_id = settings.corbenix_default_user_id
    service, telemetry = await _build_memory_service(session, settings, user_id)
    item = await service.add_context_item(
        title=payload.title,
        content=payload.content,
        source_url=payload.source_url,
        life_area=payload.life_area,
        task_id=payload.task_id,
        raw_inbox_id=payload.raw_inbox_id,
        recorder=telemetry,
    )
    await session.commit()
    await session.refresh(item)
    return _to_item_schema(item)


async def _read_bounded_upload(upload: UploadFile, max_bytes: int = MAX_DOCUMENT_BYTES) -> bytes:
    """Read uploaded bytes incrementally and reject oversized payloads before full buffering."""
    chunks: list[bytes] = []
    total = 0
    chunk_len = 1024 * 1024
    while True:
        chunk = await upload.read(chunk_len)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Tệp vượt quá giới hạn dung lượng tối đa {max_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(
    "/upload-document",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    file: UploadFile = File(...),
    life_area: LifeAreaLiteral = Form(default="study"),
    task_id: uuid.UUID | None = Form(default=None),
    chunk_size: int = Form(default=DEFAULT_CHUNK_SIZE_CHARS, ge=100, le=4000),
    chunk_overlap: int = Form(default=DEFAULT_CHUNK_OVERLAP_CHARS, ge=0, le=2000),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentUploadResponse:
    """Upload a PDF, Markdown, or TXT file, split into overlapping chunks, and embed."""
    user_id = settings.corbenix_default_user_id
    raw_bytes = await _read_bounded_upload(file)
    service, telemetry = await _build_memory_service(session, settings, user_id)
    try:
        result = await service.ingest_document(
            filename=file.filename,
            raw_bytes=raw_bytes,
            life_area=life_area,
            task_id=task_id,
            chunk_size_chars=chunk_size,
            overlap_chars=chunk_overlap,
            recorder=telemetry,
        )
    except (DocumentParseError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="task_id không tồn tại hoặc không hợp lệ.",
        ) from exc

    await session.commit()
    for item in result.items:
        await session.refresh(item)

    return DocumentUploadResponse(
        filename=result.parsed.filename,
        file_type=result.parsed.file_type,  # type: ignore[arg-type]
        page_count=result.parsed.page_count,
        chunks_created=len(result.items),
        total_chars=result.parsed.total_chars,
        estimated_tokens=result.estimated_tokens,
        items=[_to_item_schema(item) for item in result.items],
    )


@router.post("/ask", response_model=ContextAskResponse)
async def ask_documents(
    payload: ContextAskRequest,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ContextAskResponse:
    """Run Hybrid Search + token budget packing and return a cited RAG answer."""
    user_id = settings.corbenix_default_user_id
    service, telemetry = await _build_memory_service(session, settings, user_id)
    result = await service.ask_documents(
        question=payload.question,
        task_id=payload.task_id,
        life_area=payload.life_area,
        top_k=payload.top_k,
        max_context_tokens=payload.max_context_tokens,
        recorder=telemetry,
    )
    await session.commit()
    return ContextAskResponse(
        question=result.question,
        answer=result.answer,
        citations=[
            ContextCitationSchema(
                item_id=c.item_id,
                title=c.title,
                excerpt=c.excerpt,
                source_url=c.source_url,
                score=c.score,
                matched_by=c.matched_by,
            )
            for c in result.citations
        ],
        token_budget=TokenBudgetStatsSchema(
            used_tokens=result.token_budget.used_tokens,
            budget_tokens=result.token_budget.budget_tokens,
            chunks_used=result.token_budget.chunks_used,
            chunks_dropped=result.token_budget.chunks_dropped,
        ),
        provider=result.provider,
        model=result.model,
        latency_ms=result.latency_ms,
    )


@router.get("", response_model=list[ContextItemSchema])
async def search_or_list_context_items(
    q: str | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=50),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[ContextItemSchema]:
    """Run Vietnamese Hybrid Search (`q`) or list recent context items."""
    user_id = settings.corbenix_default_user_id
    if q is not None and q.strip():
        service, telemetry = await _build_memory_service(session, settings, user_id)
        hits = await service.hybrid_search(q.strip(), top_k=limit, recorder=telemetry)
        await session.commit()
        return [
            ContextItemSchema(
                id=hit.item_id,
                title=hit.title,
                content=hit.content,
                source_url=hit.source_url,
                life_area=hit.life_area,  # type: ignore[arg-type]
                score=hit.score,
            )
            for hit in hits
        ]

    rows = (
        await session.execute(
            select(ContextItem)
            .where(ContextItem.user_id == user_id)
            .order_by(ContextItem.created_at.desc(), ContextItem.id)
            .limit(limit)
        )
    ).scalars()
    return [_to_item_schema(row) for row in rows]
