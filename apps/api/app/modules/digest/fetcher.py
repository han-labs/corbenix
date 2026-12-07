"""Async RSS 2.0 / Atom fetcher and stdlib HTML/XML sanitizer for AI Tech Digest."""

from dataclasses import dataclass
from datetime import UTC, date, datetime
from email.utils import parsedate_to_datetime
import html
from html.parser import HTMLParser
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

import httpx

from app.modules.memory.schemas import validate_http_url

_TRACKING_EXACT = frozenset({"fbclid", "gclid", "mc_cid", "mc_eid", "ref"})
_WS_RE = re.compile(r"[ \t\r\f\v]+")
_MULTI_NL_RE = re.compile(r"\n{3,}")
_BLOCK_TAGS = frozenset({"p", "div", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "tr"})
_IGNORE_TAGS = frozenset({"script", "style", "noscript"})
MAX_RAW_BODY_CHARS = 6000


@dataclass(frozen=True)
class FetchedArticle:
    """Normalized article candidate extracted from RSS 2.0 or Atom XML."""

    title: str
    source_name: str
    source_url: str
    published_date: date
    raw_content: str


class _HtmlTextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._parts: list[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        _ = attrs
        low = tag.lower()
        if low in _IGNORE_TAGS:
            self._skip_depth += 1
        elif self._skip_depth == 0 and low in _BLOCK_TAGS:
            self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        low = tag.lower()
        if low in _IGNORE_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        elif self._skip_depth == 0 and low in _BLOCK_TAGS:
            self._parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0 and data:
            self._parts.append(data)

    def get_text(self) -> str:
        joined = html.unescape("".join(self._parts))
        lines = [_WS_RE.sub(" ", line).strip() for line in joined.splitlines()]
        collapsed = "\n".join(line for line in lines if line)
        return _MULTI_NL_RE.sub("\n\n", collapsed).strip()


def strip_html(raw_html: str | None) -> str:
    """Convert raw HTML or XML snippet into clean plain text without scripts/styles."""
    if not raw_html or not raw_html.strip():
        return ""
    extractor = _HtmlTextExtractor()
    extractor.feed(raw_html)
    extractor.close()
    return extractor.get_text()


def _safe_validate_url(raw_url: str | None) -> str | None:
    try:
        return validate_http_url(raw_url)
    except ValueError:
        return None


def normalize_url(raw_url: str | None) -> str | None:
    """Validate `http(s)` scheme and normalize URL (strip UTM params, fragment, trailing slash)."""
    validated = _safe_validate_url(raw_url)
    if validated is None:
        return None
    parts = urlsplit(validated)
    filtered_q = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=False)
        if not k.lower().startswith("utm_") and k.lower() not in _TRACKING_EXACT
    ]
    filtered_q.sort(key=lambda kv: (kv[0], kv[1]))
    clean_path = parts.path.rstrip("/") or "/"
    if clean_path == "/" and not filtered_q:
        clean_path = ""
    return urlunsplit(
        (
            parts.scheme.lower(),
            parts.netloc.lower(),
            clean_path,
            urlencode(filtered_q),
            "",
        )
    )


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def _child_text(elem: ET.Element, *names: str) -> str:
    target = {n.lower() for n in names}
    for child in elem:
        if _local_name(child.tag) in target:
            txt = "".join(child.itertext()).strip()
            if txt:
                return txt
    return ""


def _extract_entry_url(elem: ET.Element) -> str | None:
    # Atom `<link rel="alternate" href="..."/>` or generic `<link href="..."/>`, else `<link>text</link>`
    fallback_href: str | None = None
    for child in elem:
        if _local_name(child.tag) != "link":
            continue
        href = (child.attrib.get("href") or "").strip()
        rel = (child.attrib.get("rel") or "alternate").strip().lower()
        if href:
            if rel == "alternate":
                return _safe_validate_url(href)
            if fallback_href is None:
                fallback_href = href
        else:
            inner = (child.text or "").strip()
            if inner:
                return _safe_validate_url(inner)
    if fallback_href:
        return _safe_validate_url(fallback_href)
    return None


def _parse_pub_date(raw_date: str | None, *, tz_name: str, fallback_date: date) -> date:
    if not raw_date or not raw_date.strip():
        return fallback_date
    cleaned = raw_date.strip()
    tz = ZoneInfo(tz_name)
    dt: datetime | None = None
    try:
        iso_cand = cleaned[:-1] + "+00:00" if cleaned.endswith("Z") else cleaned
        dt = datetime.fromisoformat(iso_cand)
    except ValueError:
        try:
            dt = parsedate_to_datetime(cleaned)
        except (ValueError, TypeError):
            dt = None
    if dt is None:
        return fallback_date
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(tz).date()


def parse_feed_xml(
    xml_text: str,
    *,
    source_name: str,
    timezone: str = "Asia/Ho_Chi_Minh",
    max_items: int = 5,
    now_utc: datetime | None = None,
) -> list[FetchedArticle]:
    """Parse RSS 2.0 or Atom XML string into normalized `FetchedArticle` objects."""
    if not xml_text or not xml_text.strip():
        return []
    root = ET.fromstring(xml_text.strip())
    now = now_utc or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    today_local = now.astimezone(ZoneInfo(timezone)).date()

    root_name = _local_name(root.tag)
    if root_name == "feed":
        raw_nodes = [c for c in root if _local_name(c.tag) == "entry"]
    elif root_name == "rss":
        raw_nodes = [
            item
            for ch in root
            if _local_name(ch.tag) == "channel"
            for item in ch
            if _local_name(item.tag) == "item"
        ]
    else:
        raw_nodes = [
            el for el in root.iter() if _local_name(el.tag) in ("item", "entry")
        ]

    articles: list[FetchedArticle] = []
    for node in raw_nodes:
        raw_title = strip_html(_child_text(node, "title"))
        url = _extract_entry_url(node)
        if not raw_title or url is None:
            continue

        body_raw = (
            _child_text(node, "encoded", "content")
            or _child_text(node, "description", "summary")
        )
        clean_body = strip_html(body_raw) or raw_title
        pub_raw = _child_text(node, "published", "pubDate", "updated", "date")
        pub_date = _parse_pub_date(pub_raw, tz_name=timezone, fallback_date=today_local)
        articles.append(
            FetchedArticle(
                title=raw_title[:500],
                source_name=source_name[:128],
                source_url=url,
                published_date=pub_date,
                raw_content=clean_body[:MAX_RAW_BODY_CHARS],
            )
        )
        if len(articles) >= max_items:
            break
    return articles


async def fetch_feed(
    feed_url: str,
    *,
    source_name: str,
    max_items: int = 5,
    timezone: str = "Asia/Ho_Chi_Minh",
    now_utc: datetime | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[FetchedArticle]:
    """Fetch and parse an external RSS/Atom feed via `httpx.AsyncClient` safely."""
    safe_url = validate_http_url(feed_url)
    if safe_url is None:
        raise ValueError("Unsafe feed URL rejected (http/https only).")

    async with httpx.AsyncClient(
        timeout=10.0,
        follow_redirects=True,
        transport=transport,
        headers={"User-Agent": "Corbenix-DigestCurator/3.0 (+https://github.com/han-labs/corbenix)"},
    ) as client:
        resp = await client.get(safe_url)
        if validate_http_url(str(resp.url)) is None:
            raise ValueError("Redirected feed URL uses forbidden scheme.")
        resp.raise_for_status()
        return parse_feed_xml(
            resp.text,
            source_name=source_name,
            timezone=timezone,
            max_items=max_items,
            now_utc=now_utc,
        )
