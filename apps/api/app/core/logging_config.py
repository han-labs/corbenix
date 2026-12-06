"""Structured single-line JSON logging for Docker/Linux and local observability."""

from datetime import UTC, datetime
import json
import logging
import os
import re
import sys
from typing import TextIO

_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._\-~+/=]{6,}", re.IGNORECASE)
_SECRET_KV_RE = re.compile(
    r"((?:api_key|token|secret|password)\s*[=:]\s*)([^\s,;\"']{6,})",
    re.IGNORECASE,
)


def _redact_sensitive(text: str) -> str:
    text = _BEARER_RE.sub(r"\1[REDACTED]", text)
    return _SECRET_KV_RE.sub(r"\1[REDACTED]", text)


class JsonLogFormatter(logging.Formatter):
    """Render each log record as a single-line UTF-8 JSON object."""

    def format(self, record: logging.LogRecord) -> str:
        timestamp = (
            datetime.fromtimestamp(record.created, tz=UTC)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z")
        )
        payload: dict[str, object] = {
            "timestamp": timestamp,
            "level": record.levelname,
            "logger": record.name,
            "message": _redact_sensitive(record.getMessage()),
            "module": record.module,
        }
        trace_id = getattr(record, "trace_id", None)
        if trace_id is not None:
            payload["trace_id"] = str(trace_id)
        if record.exc_info:
            payload["exc_info"] = _redact_sensitive(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False)


def _resolve_log_level(raw_level: str) -> int:
    name = raw_level.strip().upper()
    value = logging.getLevelName(name)
    return value if isinstance(value, int) else logging.INFO


def configure_logging(
    log_format: str | None = None,
    level: str | None = None,
    *,
    stream: TextIO | None = None,
) -> None:
    """Configure root and server loggers cleanly from explicit args or env vars."""
    resolved_format = (
        log_format if log_format is not None else os.environ.get("CORBENIX_LOG_FORMAT", "json")
    ).strip().lower()
    resolved_level = _resolve_log_level(
        level if level is not None else os.environ.get("CORBENIX_LOG_LEVEL", "INFO")
    )

    handler = logging.StreamHandler(stream or sys.stdout)
    handler.setLevel(resolved_level)
    if resolved_format == "text":
        handler.setFormatter(
            logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s")
        )
    else:
        handler.setFormatter(JsonLogFormatter())

    root_logger = logging.getLogger()
    root_logger.setLevel(resolved_level)
    root_logger.handlers.clear()
    root_logger.addHandler(handler)

    for server_logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        srv_logger = logging.getLogger(server_logger_name)
        srv_logger.handlers.clear()
        srv_logger.propagate = True
        srv_logger.setLevel(resolved_level)
