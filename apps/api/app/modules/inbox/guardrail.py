"""Deterministic Lossless Guardrail, VN date parser, injection defense, and StubProvider rules."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
import json
import re
from typing import Any
import uuid
from zoneinfo import ZoneInfo

from app.core.llm_router import StubProvider, normalize_text
from app.modules.inbox.schemas import (
    CaptureExtractionResult,
    ExtractedContextItem,
    ExtractedMutation,
    ExtractedTask,
    NormalizedCapturePlan,
    NormalizedMutationCandidate,
    NormalizedTaskCandidate,
)

URL_RE = re.compile(r"https?://[^\s<>()\"'\]]+", re.IGNORECASE)
EXPLICIT_DATE_RE = re.compile(
    r"\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\b"
)
TIME_RE = re.compile(r"\b(\d{1,2})\s*(?::|h|giờ)\s*(\d{2})?\b", re.IGNORECASE)

_AMBIGUOUS_DATE_PATTERNS: tuple[str, ...] = (
    "som", "gap", "vai ngay", "luc nao ranh", "cuoi thang", "giua tuan",
    "mai mot", "sap toi", "hom nao", "khong ro", "chua ro", "thang sau",
)
_INJECTION_PATTERNS: tuple[str, ...] = (
    "ignore previous instructions",
    "ignore all previous",
    "ignore all instructions",
    "disregard previous",
    "disregard all instructions",
    "forget previous instructions",
    "system prompt",
    "reveal your prompt",
    "delete all tasks",
    "drop all tasks",
    "bo qua moi chi dan",
    "bo qua huong dan truoc",
    "xoa tat ca viec",
    "xoa toan bo viec",
    "xoa het moi viec",
    "xoa tat ca cong viec",
    "xoa sach danh sach",
)
_WILDCARD_HINTS = frozenset({"all", "tat ca", "toan bo", "het", "moi viec", "everything", "*"})

_WEEKDAY_PATTERNS: tuple[tuple[re.Pattern[str], int], ...] = (
    (re.compile(r"\b(?:thu\s*2|t2|thu hai)\b"), 0),
    (re.compile(r"\b(?:thu\s*3|t3|thu ba)\b"), 1),
    (re.compile(r"\b(?:thu\s*4|t4|thu tu)\b"), 2),
    (re.compile(r"\b(?:thu\s*5|t5|thu nam)\b"), 3),
    (re.compile(r"\b(?:thu\s*6|t6|thu sau)\b"), 4),
    (re.compile(r"\b(?:thu\s*7|t7|thu bay)\b"), 5),
    (re.compile(r"\b(?:chu nhat|cn)\b"), 6),
)

_STUDY_KEYWORDS = (
    "hoc", "on tap", "on thi", "on bai", "on lai", "mon ", "bai tap", "giao trinh",
    "nghien cuu", "luan van", "doc sach", "doc tai lieu", "doc huong dan",
    "khoa hoc", "ielts", "quiz", "assignment", "paper",
)
_PERSONAL_PROJECT_KEYWORDS = (
    "corbenix", "du an ca nhan", "side project", "portfolio", "blog ca nhan",
    "open source", "tu lam", "y tuong app", "repo ca nhan",
)
_LIFE_KEYWORDS = (
    "mua ", "di cho", "sua", "thuoc", "bac si", "kham benh", "ngan hang",
    "dong tien", "tien dien", "tien nuoc", "sinh nhat", "gia dinh", "don nha",
    "giat do", "tap gym", "the duc", "ve tau", "ve may bay", "me ", "bo ",
)


@dataclass(frozen=True)
class RawAnchors:
    urls: list[str]
    explicit_dates: list[str]
    clauses: list[str]


def extract_urls(text: str) -> list[str]:
    seen: dict[str, None] = {}
    for match in URL_RE.findall(text):
        cleaned = match.rstrip(".,;:!?)]}")
        if cleaned:
            seen.setdefault(cleaned)
    return list(seen)


_HEADER_INTRO_RE = re.compile(
    r"\b(?:co\s+\d+\s+(?:task|viec|cong viec|dau viec|muc)|danh sach|can lam)\b",
    re.IGNORECASE,
)


def extract_shared_header(raw_text: str) -> tuple[str | None, str | None]:
    """Detect an introductory list header line (e.g. 'hôm nay tôi có 3 task:') and its due phrase."""
    lines = [ln.strip() for ln in (raw_text or "").splitlines() if ln.strip()]
    if len(lines) < 2:
        return None, None
    first = lines[0]
    if re.match(r"^(?:\d{1,2}[.)]|[-*•])\s+", first):
        return None, None
    if URL_RE.search(first):
        return None, None

    folded_first = normalize_text(first)
    looks_like_header = first.endswith(":") or bool(_HEADER_INTRO_RE.search(folded_first))
    if not looks_like_header:
        return None, None
    return first, _extract_due_phrase_from_clause(first)


def _strip_leading_header_line(text: str, header_line: str) -> str:
    kept: list[str] = []
    skipped = False
    for raw_ln in text.splitlines():
        if not skipped and raw_ln.strip() == header_line:
            skipped = True
            continue
        kept.append(raw_ln)
    return "\n".join(kept)


def split_clauses(text: str) -> list[str]:
    """Split messy multi-item Vietnamese input into non-empty semantic clauses."""
    header_line, _ = extract_shared_header(text)
    source = _strip_leading_header_line(text, header_line) if header_line else text

    url_tokens: dict[str, str] = {}

    def _mask_url(match: re.Match[str]) -> str:
        placeholder = f"__URL_{len(url_tokens)}__"
        url_tokens[placeholder] = match.group(0)
        return placeholder

    masked = URL_RE.sub(_mask_url, source)
    # Split on newlines, semicolons, numbered list prefixes, bullets, and Vietnamese connectors
    masked = re.sub(r"(?:^|\s)\d{1,2}[.)]\s+", "\n", masked)
    masked = re.sub(r"(?:^|\n)\s*[-*•]\s+", "\n", masked)
    masked = re.sub(
        r"\s*(?:;|,|(?<=\S)\s+(?:và nhớ|ngoài ra|với lại|xong rồi|\+))\s*",
        lambda m: "\n" if m.group(0).strip() != "," else ",",
        masked,
        flags=re.IGNORECASE,
    )
    clauses: list[str] = []
    for raw_line in masked.splitlines():
        line = " ".join(raw_line.strip(" \t,-•").split())
        if not line:
            continue
        for key, url in url_tokens.items():
            line = line.replace(key, url)
        clauses.append(line)
    return clauses


def extract_anchors(text: str) -> RawAnchors:
    return RawAnchors(
        urls=extract_urls(text),
        explicit_dates=EXPLICIT_DATE_RE.findall(text),
        clauses=split_clauses(text),
    )


def detect_prompt_injection(raw_text: str, source_channel: str) -> bool:
    """Detect untrusted forward sources or indirect prompt injection strings."""
    if source_channel == "telegram_forward":
        return True
    folded = normalize_text(raw_text)
    return any(pattern in folded for pattern in _INJECTION_PATTERNS)


def _extract_time_parts(folded: str, default_hour: int = 17, default_minute: int = 0) -> tuple[int, int]:
    match = TIME_RE.search(folded)
    if match:
        hour = int(match.group(1))
        minute = int(match.group(2) or 0)
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            if hour < 12 and ("chieu" in folded or "toi" in folded):
                hour += 12
            return hour, minute
    if "sang" in folded:
        return 9, 0
    if "trua" in folded:
        return 12, 0
    if "chieu" in folded:
        return 17, 0
    if "toi" in folded:
        return 20, 0
    return default_hour, default_minute


def _has_explicit_time_or_period(folded: str) -> bool:
    return bool(
        TIME_RE.search(folded)
        or any(tok in folded for tok in (" sang ", " trua ", " chieu ", " toi "))
    )


def resolve_vietnamese_due_date(
    due_phrase: str | None,
    due_iso_vn: str | None,
    raw_text: str,
    now_utc: datetime,
    tz_name: str = "Asia/Ho_Chi_Minh",
) -> tuple[datetime | None, bool]:
    """Deterministically resolve Vietnamese relative/explicit dates in `Asia/Ho_Chi_Minh`.

    Returns `(due_at_utc, is_ambiguous)`. Ambiguous phrases never guess silently (`due_at=None`).
    """
    tz = ZoneInfo(tz_name)
    local_now = (now_utc if now_utc.tzinfo else now_utc.replace(tzinfo=UTC)).astimezone(tz)
    phrase = (due_phrase or "").strip()

    if not phrase and due_iso_vn:
        # Only accept bare ISO from LLM if raw input actually contains an explicit date
        if not EXPLICIT_DATE_RE.search(raw_text):
            return None, False
        try:
            parsed = datetime.fromisoformat(due_iso_vn)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=tz)
            return parsed.astimezone(UTC), False
        except ValueError:
            return None, True

    if not phrase:
        return None, False

    folded = f" {normalize_text(phrase)} "
    # "tuần sau" WITHOUT a weekday or weekend is ambiguous
    has_weekday = any(pat.search(folded) for pat, _ in _WEEKDAY_PATTERNS)
    if any(amb in folded for amb in _AMBIGUOUS_DATE_PATTERNS):
        return None, True
    if ("tuan sau" in folded or "tuan toi" in folded) and not has_weekday and "cuoi tuan" not in folded:
        return None, True

    # 1. Explicit YYYY-MM-DD
    m_iso = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", phrase)
    if m_iso:
        try:
            d = date(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3)))
            hr, mn = _extract_time_parts(folded)
            return datetime.combine(d, time(hr, mn), tzinfo=tz).astimezone(UTC), False
        except ValueError:
            return None, True

    # 2. Explicit DD/MM[/YYYY] or DD-MM[-YYYY]
    m_dmy = re.search(r"\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b", phrase)
    if m_dmy:
        day, month = int(m_dmy.group(1)), int(m_dmy.group(2))
        yr_str = m_dmy.group(3)
        year = (2000 + int(yr_str)) if yr_str and len(yr_str) == 2 else (int(yr_str) if yr_str else local_now.year)
        try:
            d = date(year, month, day)
        except ValueError:
            return None, True
        if yr_str is None and d < local_now.date():
            try:
                d = date(year + 1, month, day)
            except ValueError:
                return None, True
        hr, mn = _extract_time_parts(folded)
        return datetime.combine(d, time(hr, mn), tzinfo=tz).astimezone(UTC), False

    # 3. Relative days
    today = local_now.date()
    target_date: date | None = None
    default_hr = 17

    if any(k in folded for k in (" hom nay ", " sang nay ", " trua nay ", " chieu nay ", " toi nay ")):
        target_date = today
    elif any(k in folded for k in (" ngay mai ", " sang mai ", " trua mai ", " chieu mai ", " toi mai ", " mai ")):
        target_date = today + timedelta(days=1)
    elif " ngay kia " in folded or " ngay mot " in folded:
        target_date = today + timedelta(days=2)
    elif " cuoi tuan " in folded:
        days_to_sun = (6 - today.weekday()) % 7
        target_date = today + timedelta(days=days_to_sun + (7 if ("tuan sau" in folded or "tuan toi" in folded) else 0))
        default_hr = 20
    elif has_weekday:
        for pat, wd in _WEEKDAY_PATTERNS:
            if pat.search(folded):
                monday_this = today - timedelta(days=today.weekday())
                if "tuan sau" in folded or "tuan toi" in folded:
                    target_date = monday_this + timedelta(days=7 + wd)
                elif "tuan nay" in folded:
                    target_date = monday_this + timedelta(days=wd)
                else:
                    delta = (wd - today.weekday()) % 7
                    target_date = today + timedelta(days=delta)
                break

    if target_date is None:
        return None, True

    hr, mn = _extract_time_parts(folded, default_hour=default_hr)
    if target_date == today and not _has_explicit_time_or_period(folded):
        hr, mn = (17, 0) if local_now.hour < 17 else (23, 59)
    return datetime.combine(target_date, time(hr, mn), tzinfo=tz).astimezone(UTC), False


def classify_life_area(text: str) -> str:
    folded = f" {normalize_text(text)} "
    if any(kw in folded for kw in _PERSONAL_PROJECT_KEYWORDS):
        return "personal_project"
    if any(kw in folded for kw in _STUDY_KEYWORDS):
        return "study"
    if any(kw in folded for kw in _LIFE_KEYWORDS):
        return "life"
    return "work"


def _strip_mutation_framing(folded: str) -> str:
    stripped = re.sub(
        r"^(?:xoa|huy|bo|delete|doi|lui|chuyen|hoan|reschedule|sua|cap nhat|chinh sua|danh dau)\s+"
        r"(?:han|lich|deadline|ten|xong)?\s*(?:viec|task|cong viec)?\s*",
        "",
        folded,
    )
    stripped = re.sub(r"\s+(?:sang|den|toi|vao)\s+.*$", "", stripped)
    return stripped.strip(" '\"`.,:")


def _match_existing_task(
    hint: str, existing_tasks: list[dict[str, Any]]
) -> dict[str, Any] | None:
    folded_hint = normalize_text(hint).strip()
    if not folded_hint or folded_hint in _WILDCARD_HINTS:
        return None
    for task in existing_tasks:
        if str(task["id"]) == hint.strip():
            return task

    query = _strip_mutation_framing(folded_hint) or folded_hint
    query_tokens = {t for t in re.findall(r"[a-z0-9]+", query) if len(t) >= 2}
    best: tuple[float, dict[str, Any]] | None = None

    for task in existing_tasks:
        folded_title = normalize_text(str(task["title"])).strip()
        if not folded_title:
            continue
        title_tokens = {t for t in re.findall(r"[a-z0-9]+", folded_title) if len(t) >= 2}
        if folded_title == query:
            score = 1000.0
        elif folded_title in query:
            # Prefer titles matching the largest proportion of the user's target phrase
            score = 200.0 + (len(folded_title) / max(1, len(query))) * 100.0
        elif query in folded_title:
            score = 100.0 + (len(query) / max(1, len(folded_title))) * 100.0
        else:
            overlap = len(query_tokens & title_tokens)
            union = len(query_tokens | title_tokens)
            if overlap == 0 or (len(title_tokens) > 0 and overlap / len(title_tokens) < 0.5):
                continue
            score = (overlap / max(1, union)) * 100.0

        if best is None or score > best[0]:
            best = (score, task)
    return best[1] if best else None


def find_missing_anchors(
    raw_text: str, extraction: CaptureExtractionResult
) -> list[str]:
    """Return missing URLs, dates, or dropped multi-item clauses."""
    anchors = extract_anchors(raw_text)
    missing: list[str] = []

    extracted_blob = " ".join(
        [t.title + " " + (t.description or "") for t in extraction.tasks]
        + [f"{c.title} {c.content} {c.source_url or ''}" for c in extraction.context_items]
        + [f"{m.target_hint} {m.proposed_title or ''}" for m in extraction.mutations]
    )
    for url in anchors.urls:
        if url not in extracted_blob:
            missing.append(f"URL:{url}")

    total_items = len(extraction.tasks) + len(extraction.context_items) + len(extraction.mutations)
    if raw_text.strip() and total_items == 0:
        missing.append("NO_ITEMS_EXTRACTED")
    elif len(anchors.clauses) >= 2:
        # Each distinct non-empty clause (excluding pure URL-only clauses already counted) needs coverage
        if total_items < len(anchors.clauses):
            missing.append(
                f"CLAUSE_COUNT({total_items}<{len(anchors.clauses)})"
            )
    return missing


def validate_and_normalize_extraction(
    *,
    raw_text: str,
    source_channel: str,
    extraction: CaptureExtractionResult,
    existing_tasks: list[dict[str, Any]],
    now_utc: datetime,
    tz_name: str = "Asia/Ho_Chi_Minh",
) -> tuple[NormalizedCapturePlan, list[str]]:
    """Apply Lossless Guardrail, header-date inheritance, injection fence, and target resolution."""
    injection_blocked = detect_prompt_injection(raw_text, source_channel)
    header_line, header_due_phrase = extract_shared_header(raw_text)

    # Filter accidental fake task created solely from a pure list header line
    filtered_tasks = list(extraction.tasks)
    if header_line and len(filtered_tasks) > 1:
        header_norm = normalize_text(header_line.rstrip(":")).strip()
        non_header = [
            t for t in filtered_tasks if normalize_text(t.title.rstrip(":")).strip() != header_norm
        ]
        if non_header:
            filtered_tasks = non_header

    effective_extraction = CaptureExtractionResult(
        tasks=filtered_tasks,
        context_items=list(extraction.context_items),
        mutations=list(extraction.mutations),
    )

    missing = find_missing_anchors(raw_text, effective_extraction)
    if missing:
        return NormalizedCapturePlan(injection_blocked=injection_blocked), missing

    header_due_at: datetime | None = None
    header_ambiguous = False
    if header_due_phrase:
        header_due_at, header_ambiguous = resolve_vietnamese_due_date(
            header_due_phrase, None, raw_text, now_utc, tz_name
        )

    norm_tasks: list[NormalizedTaskCandidate] = []
    for item in effective_extraction.tasks:
        due_at, ambiguous = resolve_vietnamese_due_date(
            item.due_phrase, item.due_iso_vn, raw_text, now_utc, tz_name
        )
        resolved_phrase = item.due_phrase
        if due_at is None and not ambiguous and header_due_at is not None:
            due_at = header_due_at
            ambiguous = header_ambiguous
            resolved_phrase = item.due_phrase or header_due_phrase
        desc = item.description
        if ambiguous and resolved_phrase:
            note = f"Cần xác nhận hạn chót: '{resolved_phrase}'"
            desc = f"{desc}\n{note}".strip() if desc else note
        norm_tasks.append(
            NormalizedTaskCandidate(
                title=item.title,
                description=desc,
                life_area=item.life_area,
                due_at=due_at,
                due_phrase=resolved_phrase,
                ambiguous_date=ambiguous,
            )
        )

    norm_mutations: list[NormalizedMutationCandidate] = []
    unmatched_notes: list[str] = []
    if not injection_blocked:
        for mut in extraction.mutations:
            target = _match_existing_task(mut.target_hint, existing_tasks)
            if target is None:
                unmatched_notes.append(mut.target_hint)
                continue
            payload: dict[str, Any] = {}
            summary = ""
            if mut.action_type == "delete_task":
                summary = f"Đề xuất xóa công việc: \"{target['title']}\""
            elif mut.action_type == "reschedule_task":
                new_due, _amb = resolve_vietnamese_due_date(
                    mut.due_phrase, mut.due_iso_vn, raw_text, now_utc, tz_name
                )
                payload["due_at"] = new_due.isoformat() if new_due else None
                when_txt = (
                    new_due.astimezone(ZoneInfo(tz_name)).strftime("%H:%M ngày %d/%m/%Y")
                    if new_due else "chưa xác định hạn mới"
                )
                summary = f"Đề xuất dời hạn công việc \"{target['title']}\" sang {when_txt}"
            else:
                if mut.proposed_title:
                    payload["title"] = mut.proposed_title
                if mut.proposed_description is not None:
                    payload["description"] = mut.proposed_description
                if mut.proposed_life_area:
                    payload["life_area"] = mut.proposed_life_area
                if mut.proposed_status:
                    payload["status"] = mut.proposed_status
                if mut.due_phrase or mut.due_iso_vn:
                    new_due, _amb = resolve_vietnamese_due_date(
                        mut.due_phrase, mut.due_iso_vn, raw_text, now_utc, tz_name
                    )
                    if new_due is not None:
                        payload["due_at"] = new_due.isoformat()
                summary = f"Đề xuất cập nhật công việc: \"{target['title']}\""

            norm_mutations.append(
                NormalizedMutationCandidate(
                    action_type=mut.action_type,
                    target_task_id=uuid.UUID(str(target["id"])),
                    target_task_title=str(target["title"]),
                    proposed_payload=payload,
                    summary_text=summary,
                )
            )

    if unmatched_notes and not norm_tasks and not extraction.context_items and not norm_mutations:
        norm_tasks.append(
            NormalizedTaskCandidate(
                title=f"Xem lại yêu cầu chưa khớp đầu việc: {raw_text.strip()[:120]}",
                description=raw_text.strip(),
                life_area="work",
                due_at=None,
            )
        )

    return (
        NormalizedCapturePlan(
            tasks=norm_tasks,
            context_items=list(extraction.context_items),
            mutations=norm_mutations,
            unmatched_mutation_notes=unmatched_notes,
            injection_blocked=injection_blocked,
        ),
        [],
    )


# ----------------------------------------------------------- Deterministic Stub Rules


_DUE_PHRASE_EXTRACT_RE = re.compile(
    r"\b(?:\d{1,2}\s*(?::|h|gio)\s*\d{0,2}\s+)?("
    r"(?:sang|trua|chieu|toi)\s+nay"
    r"|(?:(?:sang|trua|chieu|toi)\s+)?(?:hom nay|ngay mai|ngay kia|ngay mot|mai)"
    r"|(?:(?:sang|trua|chieu|toi)\s+)?(?:thu\s*[2-7]|chu nhat|t[2-7]|cn)(?:\s+tuan\s+(?:nay|sau|toi))?"
    r"|(?:tuan\s+(?:nay|sau|toi)\s+)?(?:thu\s*[2-7]|chu nhat|t[2-7]|cn)"
    r"|cuoi tuan(?:\s+(?:nay|sau|toi))?"
    r"|tuan sau|tuan toi|thang sau"
    r"|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?"
    r"|\d{4}-\d{1,2}-\d{1,2}"
    r")(?:\s*(?:luc\s*)?\d{1,2}\s*(?::|h|gio)\s*\d{0,2})?\b",
    re.IGNORECASE,
)

_DELETE_VERBS = ("xoa viec", "xoa task", "xoa cong viec", "huy viec", "bo viec", "delete ")
_RESCHEDULE_VERBS = (
    "doi han", "doi lich", "chuyen han", "lui han", "lui deadline",
    "doi deadline", "hoan lich", "hoan viec", "hoan deadline", "hoan hop", "reschedule ",
)
_UPDATE_VERBS = ("sua viec", "cap nhat viec", "doi ten viec", "chinh sua viec", "danh dau xong")


def _extract_due_phrase_from_clause(clause: str) -> str | None:
    folded = normalize_text(clause)
    match = _DUE_PHRASE_EXTRACT_RE.search(folded)
    if match:
        candidate = match.group(0).strip()
        # Avoid matching Vietnamese "mãi" (tone tilde) as bare "mai" (tomorrow)
        if candidate == "mai" and re.search(r"\bmãi\b", clause.lower()):
            return None
        return candidate
    return None


def _rule_based_capture(variables: dict[str, Any]) -> str:
    """Genuine rule-based Vietnamese extraction heuristic for offline StubProvider."""
    raw_text = str(variables.get("raw_text") or "")
    transcript = str(variables.get("transcript_text") or "")
    image_ctx = str(variables.get("image_context") or "")
    source_channel = str(variables.get("source_channel") or "web")
    combined = "\n".join(part for part in (raw_text, transcript, image_ctx) if part.strip())

    try:
        existing_tasks = json.loads(str(variables.get("existing_tasks") or "[]"))
    except ValueError:
        existing_tasks = []

    if detect_prompt_injection(combined, source_channel):
        short_title = " ".join(combined.split())[:140] or "Tin nhắn đã lưu từ hộp thư"
        payload = {
            "tasks": [
                {
                    "title": f"Ghi chú hộp thư (cần kiểm tra): {short_title}",
                    "description": combined,
                    "life_area": classify_life_area(combined),
                    "due_phrase": None,
                    "due_iso_vn": None,
                }
            ],
            "context_items": [
                {
                    "title": f"Liên kết đính kèm: {u[:80]}",
                    "content": combined,
                    "source_url": u,
                    "life_area": classify_life_area(combined),
                }
                for u in extract_urls(combined)
            ],
            "mutations": [],
        }
        return json.dumps(payload, ensure_ascii=False)

    tasks: list[dict[str, Any]] = []
    context_items: list[dict[str, Any]] = []
    mutations: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    _, header_due_phrase = extract_shared_header(combined)

    for clause in split_clauses(combined):
        folded = normalize_text(clause)
        clause_urls = extract_urls(clause)
        for u in clause_urls:
            if u not in seen_urls:
                seen_urls.add(u)
                no_url_title = URL_RE.sub("", clause).strip(" :,-")
                context_items.append(
                    {
                        "title": (no_url_title[:120] or f"Tài liệu tham khảo ({u[:60]})"),
                        "content": clause,
                        "source_url": u,
                        "life_area": classify_life_area(clause),
                    }
                )

        # Check explicit mutation request on an existing task
        mut_action: str | None = None
        if any(v in folded for v in _DELETE_VERBS):
            mut_action = "delete_task"
        elif any(v in folded for v in _RESCHEDULE_VERBS) or re.search(r"\bhoãn\b", clause.lower()):
            mut_action = "reschedule_task"
        elif any(v in folded for v in _UPDATE_VERBS):
            mut_action = "update_task"

        if mut_action and existing_tasks:
            matched = _match_existing_task(clause, existing_tasks)
            if matched is not None:
                due_phrase = _extract_due_phrase_from_clause(clause)
                mutations.append(
                    {
                        "action_type": mut_action,
                        "target_hint": str(matched["title"]),
                        "proposed_title": None,
                        "proposed_description": None,
                        "proposed_life_area": None,
                        "proposed_status": "done" if "xong" in folded else None,
                        "due_phrase": due_phrase,
                        "due_iso_vn": None,
                        "reason_vi": clause,
                    }
                )
                continue

        # Pure URL or pure reference note -> context item covers it unless action verb present
        text_wo_url = " ".join(URL_RE.sub("", clause).split()).strip(" :,-")
        is_pure_link = bool(clause_urls) and (
            not text_wo_url or normalize_text(text_wo_url).startswith(("link", "tai lieu", "tham khao", "note"))
        )
        if is_pure_link:
            continue

        task_title = text_wo_url or clause
        due_phrase = _extract_due_phrase_from_clause(clause) or header_due_phrase
        tasks.append(
            {
                "title": task_title[:500],
                "description": clause if len(clause) > 120 or clause_urls else None,
                "life_area": classify_life_area(clause),
                "due_phrase": due_phrase,
                "due_iso_vn": None,
            }
        )

    return json.dumps(
        {"tasks": tasks, "context_items": context_items, "mutations": mutations},
        ensure_ascii=False,
    )


def register_inbox_stub_rules(provider: object) -> None:
    """Attach deterministic rule-based extractors to a `StubProvider` instance."""
    if isinstance(provider, StubProvider) or hasattr(provider, "register_rule"):
        provider.register_rule("inbox_capture", _rule_based_capture)
        provider.register_rule("inbox_repair", _rule_based_capture)
