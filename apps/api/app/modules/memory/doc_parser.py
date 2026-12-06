"""Document parsing (PDF, Markdown, TXT) and overlapping citation-aware chunker."""

from dataclasses import dataclass
import io
from pathlib import Path
import re

from pypdf import PdfReader

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024  # 10 MiB hard ceiling
DEFAULT_CHUNK_SIZE_CHARS = 900
DEFAULT_CHUNK_OVERLAP_CHARS = 150
SUPPORTED_EXTENSIONS = frozenset({".pdf", ".md", ".markdown", ".txt"})

_MD_HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_HORIZONTAL_SPACE_RE = re.compile(r"[ \t\f\v]+")
_SENTENCE_SEPARATORS = ("\n\n", "\n", ". ", "? ", "! ", " ")


class DocumentParseError(ValueError):
    """Raised when an uploaded document fails size, format, or text-extraction checks."""


@dataclass(frozen=True)
class ParsedSection:
    """Logical page (PDF) or heading section (Markdown/TXT) extracted from a document."""

    page_number: int | None
    section_title: str | None
    text: str


@dataclass(frozen=True)
class ParsedChunk:
    """Single overlapping chunk ready for embedding and citation storage."""

    chunk_index: int
    total_chunks: int
    page_number: int | None
    section_title: str | None
    text: str


@dataclass(frozen=True)
class ParsedDocument:
    """Normalized document metadata plus ordered overlapping chunks."""

    filename: str
    file_type: str  # "pdf" | "md" | "txt"
    page_count: int
    total_chars: int
    chunks: list[ParsedChunk]


def sanitize_filename(raw_filename: str | None) -> str:
    """Strip directories/control characters cleanly from client-supplied filenames."""
    base = Path((raw_filename or "").strip()).name
    cleaned = "".join(ch for ch in base if ord(ch) >= 32 and ch not in {'"', "'", "<", ">", "|"})
    cleaned = cleaned.strip()
    if not cleaned:
        return "document.txt"
    return cleaned[:180]


def clean_extracted_text(text: str) -> str:
    """Strip null bytes and normalize line breaks and whitespace without losing structure."""
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [_HORIZONTAL_SPACE_RE.sub(" ", line).strip() for line in text.split("\n")]
    normalized = "\n".join(lines)
    return _MULTI_NEWLINE_RE.sub("\n\n", normalized).strip()


def _detect_file_type(filename: str) -> str:
    suffix = Path(filename).suffix.lower()
    if suffix not in SUPPORTED_EXTENSIONS:
        raise DocumentParseError(
            f"Định dạng tệp '{suffix or '(không có đuôi)'}' chưa được hỗ trợ. "
            "Chỉ chấp nhận .pdf, .md, .markdown hoặc .txt."
        )
    if suffix == ".pdf":
        return "pdf"
    if suffix in (".md", ".markdown"):
        return "md"
    return "txt"


def _extract_pdf_sections(raw_bytes: bytes) -> tuple[int, list[ParsedSection]]:
    try:
        reader = PdfReader(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise DocumentParseError(
            f"Không thể đọc tệp PDF ({type(exc).__name__})."
        ) from exc

    if reader.is_encrypted:
        try:
            if reader.decrypt("") == 0:
                raise DocumentParseError("Tệp PDF đang được đặt mật khẩu bảo vệ.")
        except DocumentParseError:
            raise
        except Exception as exc:
            raise DocumentParseError("Tệp PDF đang được mã hóa và không thể giải mã.") from exc

    page_count = len(reader.pages)
    if page_count == 0:
        raise DocumentParseError("Tệp PDF không có trang nào.")

    sections: list[ParsedSection] = []
    for page_num, page in enumerate(reader.pages, start=1):
        try:
            raw_text = page.extract_text() or ""
        except Exception as exc:
            raise DocumentParseError(
                f"Lỗi trích xuất văn bản tại trang {page_num} ({type(exc).__name__})."
            ) from exc
        cleaned = clean_extracted_text(raw_text)
        if cleaned:
            sections.append(ParsedSection(page_number=page_num, section_title=None, text=cleaned))

    if not sections:
        raise DocumentParseError(
            "Không tìm thấy nội dung văn bản trong tệp PDF (tệp có thể chỉ chứa ảnh quét)."
        )
    return page_count, sections


def _decode_text_bytes(raw_bytes: bytes) -> str:
    decoded = raw_bytes.decode("utf-8-sig", errors="replace")
    return clean_extracted_text(decoded)


def _extract_markdown_sections(raw_bytes: bytes) -> list[ParsedSection]:
    text = _decode_text_bytes(raw_bytes)
    if not text:
        raise DocumentParseError("Tệp Markdown không có nội dung văn bản.")

    sections: list[ParsedSection] = []
    current_title: str | None = None
    buffer: list[str] = []

    for line in text.split("\n"):
        match = _MD_HEADING_RE.match(line.strip())
        if match:
            body = clean_extracted_text("\n".join(buffer))
            if body:
                sections.append(ParsedSection(page_number=None, section_title=current_title, text=body))
            current_title = match.group(2).strip()[:140] or None
            buffer = [line]
        else:
            buffer.append(line)

    tail_body = clean_extracted_text("\n".join(buffer))
    if tail_body:
        sections.append(ParsedSection(page_number=None, section_title=current_title, text=tail_body))

    if not sections:
        raise DocumentParseError("Tệp Markdown không có nội dung văn bản.")
    return sections


def _extract_txt_sections(raw_bytes: bytes) -> list[ParsedSection]:
    text = _decode_text_bytes(raw_bytes)
    if not text:
        raise DocumentParseError("Tệp văn bản trống hoặc không chứa nội dung hợp lệ.")
    return [ParsedSection(page_number=None, section_title=None, text=text)]


def _split_oversized_text(text: str, max_len: int, sep_idx: int = 0) -> list[str]:
    """Recursively split `text` into atomic units <= `max_len` along natural separators."""
    stripped = text.strip()
    if not stripped:
        return []
    if len(stripped) <= max_len:
        return [stripped]
    if sep_idx >= len(_SENTENCE_SEPARATORS):
        return [stripped[i : i + max_len] for i in range(0, len(stripped), max_len)]

    sep = _SENTENCE_SEPARATORS[sep_idx]
    parts = stripped.split(sep)
    if len(parts) == 1:
        return _split_oversized_text(stripped, max_len, sep_idx + 1)

    units: list[str] = []
    for idx, part in enumerate(parts):
        piece = part.strip()
        if not piece:
            continue
        if sep in (". ", "? ", "! ") and idx < len(parts) - 1 and not piece.endswith((".", "?", "!")):
            piece = f"{piece}{sep[0]}"
        if len(piece) <= max_len:
            units.append(piece)
        else:
            units.extend(_split_oversized_text(piece, max_len, sep_idx + 1))
    return units


def _overlap_tail(chunk_text_value: str, overlap_chars: int) -> str:
    if overlap_chars <= 0 or not chunk_text_value:
        return ""
    if len(chunk_text_value) <= overlap_chars:
        return chunk_text_value
    tail = chunk_text_value[-overlap_chars:]
    space_idx = tail.find(" ")
    if 0 < space_idx < len(tail) - 1:
        return tail[space_idx + 1 :].strip()
    return tail.strip()


def chunk_text(
    text: str,
    *,
    chunk_size_chars: int = DEFAULT_CHUNK_SIZE_CHARS,
    overlap_chars: int = DEFAULT_CHUNK_OVERLAP_CHARS,
) -> list[str]:
    """Split text into overlapping chunks prioritizing paragraph/sentence boundaries."""
    if not 100 <= chunk_size_chars <= 4000:
        raise ValueError("chunk_size_chars phải nằm trong khoảng 100 đến 4000 ký tự.")
    if not 0 <= overlap_chars < chunk_size_chars:
        raise ValueError("overlap_chars phải >= 0 và nhỏ hơn chunk_size_chars.")

    cleaned = clean_extracted_text(text)
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size_chars:
        return [cleaned]

    units = _split_oversized_text(cleaned, chunk_size_chars)
    chunks: list[str] = []
    current = ""

    for unit in units:
        separator = " " if current else ""
        candidate = f"{current}{separator}{unit}" if current else unit
        if len(candidate) <= chunk_size_chars:
            current = candidate
            continue

        if current:
            chunks.append(current)
            tail = _overlap_tail(current, overlap_chars)
            # Keep overlap only if merging with `unit` fits inside `chunk_size_chars`.
            if tail and len(tail) + 1 + len(unit) <= chunk_size_chars:
                current = f"{tail} {unit}"
            else:
                current = unit
        else:
            chunks.append(unit)
            current = ""

    if current and (not chunks or current != chunks[-1]):
        chunks.append(current)
    return chunks


def format_chunk_title(filename: str, file_type: str, chunk: ParsedChunk) -> str:
    """Build concise, bounded <=500 char Vietnamese citation title for a chunk."""
    if file_type == "pdf":
        suffix = f" — Trang {chunk.page_number or 1} (Đoạn {chunk.chunk_index}/{chunk.total_chunks})"
    else:
        section_label = chunk.section_title or f"Đoạn {chunk.chunk_index}"
        suffix = f" — {section_label} ({chunk.chunk_index}/{chunk.total_chunks})"

    max_prefix = max(20, 500 - len(suffix))
    trimmed_name = filename if len(filename) <= max_prefix else f"{filename[: max_prefix - 1]}…"
    title = f"{trimmed_name}{suffix}"
    return title[:500]


def parse_and_chunk_document(
    filename: str | None,
    raw_bytes: bytes,
    *,
    chunk_size_chars: int = DEFAULT_CHUNK_SIZE_CHARS,
    overlap_chars: int = DEFAULT_CHUNK_OVERLAP_CHARS,
) -> ParsedDocument:
    """Validate size/type, extract PDF/MD/TXT text, and produce overlapping cited chunks."""
    if not raw_bytes:
        raise DocumentParseError("Tệp tải lên đang rỗng (0 bytes).")
    if len(raw_bytes) > MAX_DOCUMENT_BYTES:
        raise DocumentParseError(
            f"Tệp vượt quá giới hạn dung lượng tối đa {MAX_DOCUMENT_BYTES // (1024 * 1024)} MB."
        )

    safe_name = sanitize_filename(filename)
    file_type = _detect_file_type(safe_name)

    if file_type == "pdf":
        page_count, sections = _extract_pdf_sections(raw_bytes)
    elif file_type == "md":
        page_count = 1
        sections = _extract_markdown_sections(raw_bytes)
    else:
        page_count = 1
        sections = _extract_txt_sections(raw_bytes)

    raw_chunks: list[tuple[int | None, str | None, str]] = []
    for section in sections:
        for piece in chunk_text(
            section.text,
            chunk_size_chars=chunk_size_chars,
            overlap_chars=overlap_chars,
        ):
            raw_chunks.append((section.page_number, section.section_title, piece))

    if not raw_chunks:
        raise DocumentParseError("Không tạo được đoạn văn bản hợp lệ nào từ tệp này.")

    total = len(raw_chunks)
    parsed_chunks = [
        ParsedChunk(
            chunk_index=idx,
            total_chunks=total,
            page_number=page_num,
            section_title=section_title,
            text=piece,
        )
        for idx, (page_num, section_title, piece) in enumerate(raw_chunks, start=1)
    ]
    total_chars = sum(len(c.text) for c in parsed_chunks)

    return ParsedDocument(
        filename=safe_name,
        file_type=file_type,
        page_count=page_count,
        total_chars=total_chars,
        chunks=parsed_chunks,
    )
