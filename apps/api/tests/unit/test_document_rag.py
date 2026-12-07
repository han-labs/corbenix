"""Unit and API integration tests for T-019: pypdf RAG parsing, token budget, JSON logging & Q&A."""

import io
import json
import logging
import os
import uuid

from httpx import ASGITransport, AsyncClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
import pytest
from sqlalchemy import NullPool, delete
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import Settings, get_settings
from app.core.db import engine as app_engine
from app.core.llm_router import CompletionResult, LLMRouter, ProviderError
from app.core.logging_config import JsonLogFormatter, configure_logging
from app.core.token_budget import BudgetChunk, estimate_tokens, trim_context_chunks
from app.main import app as fastapi_app
from app.modules.agent_config.models import AgentConfig
from app.modules.memory.doc_parser import (
    MAX_DOCUMENT_BYTES,
    DocumentParseError,
    chunk_text,
    parse_and_chunk_document,
)
from app.modules.memory.models import ContextItem
from app.modules.memory.service import MemoryService
from app.modules.telemetry.models import AgentTrace, LlmUsageLog

TEST_TOKEN = "test-corbenix-t019-rag-token"


def _escape_pdf_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_pdf_bytes(pages_text: list[str]) -> bytes:
    """Create a valid multi-page PDF in memory with real extractable Helvetica text objects."""
    writer = PdfWriter()
    for page_text in pages_text:
        page = writer.add_blank_page(width=612, height=792)
        font_dict = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        font_ref = writer._add_object(font_dict)
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
        )
        content_stream = DecodedStreamObject()
        escaped = _escape_pdf_text(page_text)
        content_stream.set_data(f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1"))
        stream_ref = writer._add_object(content_stream)
        page[NameObject("/Contents")] = stream_ref

    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


async def _cleanup_user_rows(db_url: str, user_id: uuid.UUID) -> None:
    eng = create_async_engine(db_url, poolclass=NullPool)
    sf = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    async with sf() as session:
        for model in (ContextItem, AgentConfig, AgentTrace, LlmUsageLog):
            await session.execute(delete(model).where(model.user_id == user_id))
        await session.commit()
    await eng.dispose()


# ------------------------------------------------------------------ JSON Logging & Token Budget


def test_json_log_formatter_single_line_and_secret_redaction():
    formatter = JsonLogFormatter()
    record = logging.LogRecord(
        name="corbenix.memory",
        level=logging.INFO,
        pathname=__file__,
        lineno=42,
        msg="Uploaded document using Bearer super-secret-token-123 and api_key=my-secret-key",
        args=(),
        exc_info=None,
    )
    record.trace_id = "abc123trace"
    rendered = formatter.format(record)

    assert "\n" not in rendered
    parsed = json.loads(rendered)
    assert parsed["level"] == "INFO"
    assert parsed["logger"] == "corbenix.memory"
    assert parsed["trace_id"] == "abc123trace"
    assert parsed["timestamp"].endswith("Z")
    assert "super-secret-token-123" not in rendered
    assert "my-secret-key" not in rendered
    assert "[REDACTED]" in parsed["message"]


def test_configure_logging_switches_formats_cleanly():
    stream = io.StringIO()
    old_format = os.environ.get("CORBENIX_LOG_FORMAT")
    try:
        configure_logging(log_format="json", level="WARNING", stream=stream)
        logging.getLogger("corbenix.test").warning("JSON active")
        line = stream.getvalue().strip()
        assert json.loads(line)["message"] == "JSON active"

        stream.truncate(0)
        stream.seek(0)
        configure_logging(log_format="text", level="INFO", stream=stream)
        logging.getLogger("corbenix.test").info("Text active")
        assert "Text active" in stream.getvalue()
        assert not stream.getvalue().strip().startswith("{")
    finally:
        configure_logging(log_format=old_format or "json", level="INFO")


def test_estimate_tokens_and_trim_context_chunks():
    assert estimate_tokens("") == 0
    assert estimate_tokens("   \n\t ") == 0
    vn_tokens = estimate_tokens("Hướng dẫn triển khai cơ sở dữ liệu PostgreSQL có dấu")
    assert vn_tokens >= 12

    chunks = [
        BudgetChunk(item_id="1", title="Chunk 1", content="Short content sentence."),
        BudgetChunk(
            item_id="2",
            title="Chunk 2",
            content=" ".join(["PostgreSQL HNSW vector similarity index detail sentence."] * 25),
        ),
        BudgetChunk(item_id="3", title="Chunk 3", content="Should be dropped due to budget."),
    ]
    res = trim_context_chunks(chunks, max_tokens=160)
    assert res.budget_tokens == 160
    assert res.total_tokens <= 160
    assert res.selected_chunks[0].item_id == "1"
    assert len(res.selected_chunks) == 2
    assert res.truncated is True
    assert res.dropped_count == 1

    with pytest.raises(ValueError):
        trim_context_chunks(chunks, max_tokens=0)


# ------------------------------------------------------------------ Document Parser & Chunker


def test_doc_parser_pdf_markdown_txt_and_validation():
    pdf_bytes = _build_pdf_bytes(
        [
            "Corbenix RAG Phase 3 introduction page one with HNSW vector search overview.",
            "Second page describes Context Budget and structured JSON logging guarantees.",
        ]
    )
    parsed_pdf = parse_and_chunk_document("../../nested/guide.pdf", pdf_bytes)
    assert parsed_pdf.filename == "guide.pdf"
    assert parsed_pdf.file_type == "pdf"
    assert parsed_pdf.page_count == 2
    assert len(parsed_pdf.chunks) == 2
    assert parsed_pdf.chunks[0].page_number == 1
    assert parsed_pdf.chunks[1].page_number == 2

    # Overlapping multi-chunk text check
    long_text = " ".join([f"Paragraph sentence {i} about Postgres indexing." for i in range(45)])
    chunks = chunk_text(long_text, chunk_size_chars=300, overlap_chars=80)
    assert len(chunks) >= 3
    # Adjacent chunk shares overlapping trailing words from previous chunk
    tail_word = chunks[0].split()[-2]
    assert tail_word in chunks[1]

    # Markdown section extraction
    md_bytes = (
        "# Kiến trúc RAG\n\nHệ thống dùng Hybrid Search RRF.\n\n"
        "## Ngân sách Token\n\nCắt ngữ cảnh theo mức ưu tiên.\x00\n"
    ).encode("utf-8")
    parsed_md = parse_and_chunk_document("notes.md", md_bytes)
    assert parsed_md.file_type == "md"
    assert len(parsed_md.chunks) == 2
    assert parsed_md.chunks[0].section_title == "Kiến trúc RAG"
    assert parsed_md.chunks[1].section_title == "Ngân sách Token"
    assert "\x00" not in parsed_md.chunks[1].text

    # Error branches
    with pytest.raises(DocumentParseError):
        parse_and_chunk_document("bad.exe", b"binary")
    with pytest.raises(DocumentParseError):
        parse_and_chunk_document("empty.txt", b"   \n ")
    with pytest.raises(DocumentParseError):
        parse_and_chunk_document("corrupt.pdf", b"%PDF-not-a-valid-body")
    with pytest.raises(DocumentParseError):
        parse_and_chunk_document("huge.txt", b"a" * (MAX_DOCUMENT_BYTES + 1))


async def test_memory_service_ask_http_provider_and_failover(db_session):
    uid = uuid.uuid4()
    router = LLMRouter.from_settings(Settings(llm_provider="stub", embedding_provider="stub"))
    service = MemoryService(db_session, router, user_id=uid)
    await service.add_context_item(
        title="Ngân sách Corbenix Phase 3",
        content="Ngân sách tối đa hằng tháng là 5 USD cho toàn bộ lượt gọi LLM.",
        life_area="work",
    )

    class _WorkingProvider:
        name = "gemini"
        model = "gemini-2.5-flash"

        async def complete(self, request):
            assert request.prompt_name == "document_rag_ask"
            assert "<context_chunks>" in request.user
            assert "5 USD" in request.user
            return CompletionResult(
                text=json.dumps({"answer": "Ngân sách tối đa là 5 USD/tháng [1]."}, ensure_ascii=False),
                tokens_in=45,
                tokens_out=12,
                provider=self.name,
                model=self.model,
            )

    router.llm = _WorkingProvider()
    res_ok = await service.ask_documents(question="Ngân sách hằng tháng bao nhiêu?")
    assert res_ok.provider == "gemini"
    assert res_ok.model == "gemini-2.5-flash"
    assert "[1]" in res_ok.answer
    assert len(res_ok.citations) == 1

    class _FailingProvider:
        name = "groq"
        model = "llama-broken"

        async def complete(self, request):
            raise ProviderError("upstream timeout")

    router.llm = _FailingProvider()
    router.backups = []
    res_fb = await service.ask_documents(question="Ngân sách hằng tháng bao nhiêu?")
    assert res_fb.provider == "stub"
    assert res_fb.model == "stub-extractive-fallback"
    assert "[1]" in res_fb.answer


# ------------------------------------------------------------------ End-to-End API Flow


async def test_document_upload_and_cited_ask_endpoints():
    base = get_settings()
    user_id = uuid.uuid4()
    test_settings = base.model_copy(
        update={
            "corbenix_api_token": TEST_TOKEN,
            "corbenix_default_user_id": user_id,
            "llm_provider": "stub",
            "embedding_provider": "stub",
            "telegram_bot_token": "",
        }
    )
    fastapi_app.dependency_overrides[get_settings] = lambda: test_settings
    auth_headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    try:
        async with AsyncClient(
            transport=ASGITransport(app=fastapi_app), base_url="http://testserver"
        ) as ac:
            # Unauthorized rejected
            unauth = await ac.post(
                "/api/v1/context-items/ask",
                json={"question": "Test auth"},
            )
            assert unauth.status_code == 401

            # Invalid file extension & empty file return 422
            bad_ext = await ac.post(
                "/api/v1/context-items/upload-document",
                headers=auth_headers,
                files={"file": ("script.py", b"print('hi')", "text/plain")},
            )
            assert bad_ext.status_code == 422

            empty_txt = await ac.post(
                "/api/v1/context-items/upload-document",
                headers=auth_headers,
                files={"file": ("empty.txt", b"", "text/plain")},
            )
            assert empty_txt.status_code == 422

            # Empty knowledge base returns honest grounded Vietnamese fallback (zero hallucination)
            empty_ask = await ac.post(
                "/api/v1/context-items/ask",
                headers=auth_headers,
                json={"question": "Quantum fusion reactor protocol?"},
            )
            assert empty_ask.status_code == 200
            empty_body = empty_ask.json()
            assert empty_body["citations"] == []
            assert "Chưa tìm thấy đoạn tài liệu phù hợp" in empty_body["answer"]
            assert empty_body["token_budget"]["used_tokens"] == 0

            # Upload real 2-page PDF
            pdf_bytes = _build_pdf_bytes(
                [
                    "Page 1: Corbenix uses RRF k=60 hybrid retrieval over PostgreSQL and pgvector HNSW.",
                    "Page 2: Token budget manager enforces 1600 max context tokens cleanly.",
                ]
            )
            up_pdf = await ac.post(
                "/api/v1/context-items/upload-document",
                headers=auth_headers,
                files={"file": ("rag_architecture.pdf", pdf_bytes, "application/pdf")},
                data={"life_area": "study", "chunk_size": "900", "chunk_overlap": "150"},
            )
            assert up_pdf.status_code == 201, up_pdf.text
            pdf_json = up_pdf.json()
            assert pdf_json["file_type"] == "pdf"
            assert pdf_json["page_count"] == 2
            assert pdf_json["chunks_created"] == 2
            assert "Trang 1" in pdf_json["items"][0]["title"]
            assert "Trang 2" in pdf_json["items"][1]["title"]

            # Upload overlapping Markdown document
            long_md = (
                "# Quy trình sao lưu Corbenix\n\n"
                + " ".join(["Dùng pg_dump sao lưu PostgreSQL định kỳ hằng tuần."] * 22)
            ).encode("utf-8")
            up_md = await ac.post(
                "/api/v1/context-items/upload-document",
                headers=auth_headers,
                files={"file": ("backup.md", long_md, "text/markdown")},
                data={"life_area": "work", "chunk_size": "320", "chunk_overlap": "60"},
            )
            assert up_md.status_code == 201, up_md.text
            md_json = up_md.json()
            assert md_json["file_type"] == "md"
            assert md_json["chunks_created"] >= 3

            # Ask grounded RAG question -> cites PDF chunk & honors token budget
            ask_res = await ac.post(
                "/api/v1/context-items/ask",
                headers=auth_headers,
                json={
                    "question": "Corbenix hybrid retrieval HNSW PostgreSQL?",
                    "life_area": "study",
                    "top_k": 5,
                    "max_context_tokens": 500,
                },
            )
            assert ask_res.status_code == 200, ask_res.text
            ask_body = ask_res.json()
            assert len(ask_body["citations"]) >= 1
            assert "rag_architecture.pdf" in ask_body["citations"][0]["title"]
            assert "[1]" in ask_body["answer"]
            assert 0 < ask_body["token_budget"]["used_tokens"] <= 500
            assert ask_body["token_budget"]["budget_tokens"] == 500
            assert ask_body["provider"] == "stub"

            # Unknown task_id returns clean 422 instead of 500
            bad_task = await ac.post(
                "/api/v1/context-items/upload-document",
                headers=auth_headers,
                files={"file": ("note.txt", b"Clean text content for task check.", "text/plain")},
                data={"task_id": str(uuid.uuid4())},
            )
            assert bad_task.status_code == 422

            # task_id / wrong life_area isolation filter returns honest empty fallback
            wrong_area = await ac.post(
                "/api/v1/context-items/ask",
                headers=auth_headers,
                json={
                    "question": "Corbenix hybrid retrieval HNSW PostgreSQL?",
                    "life_area": "life",
                },
            )
            assert wrong_area.status_code == 200
            assert wrong_area.json()["citations"] == []
            assert "Chưa tìm thấy đoạn tài liệu phù hợp" in wrong_area.json()["answer"]
    finally:
        fastapi_app.dependency_overrides.clear()
        await _cleanup_user_rows(test_settings.database_url, user_id)
        await app_engine.dispose()
