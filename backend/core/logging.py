"""Structured logging configuration and per-request correlation context."""

from contextvars import ContextVar
from datetime import datetime, timezone
import json
import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path
import sys

_request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")

_STANDARD_EXTRA_FIELDS = ("method", "path", "status_code", "duration_ms", "client_ip")


def get_request_id() -> str:
    """Return the active request correlation ID for the current context."""
    return _request_id_ctx.get()


def set_request_id(request_id: str):
    """Bind a request correlation ID and return the reset token."""
    return _request_id_ctx.set(request_id)


def reset_request_id(token) -> None:
    """Restore the previous request correlation ID."""
    _request_id_ctx.reset(token)


class _RequestIdFilter(logging.Filter):
    """Attach the active request_id to every log record."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = get_request_id()
        return True


class JsonLogFormatter(logging.Formatter):
    """Structured JSON log formatter suitable for production log aggregation."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "request_id": getattr(record, "request_id", "-"),
            "message": record.getMessage(),
        }
        for field in _STANDARD_EXTRA_FIELDS:
            value = getattr(record, field, None)
            if value is not None:
                payload[field] = value
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def _build_formatter(log_format: str) -> logging.Formatter:
    if log_format.lower() == "json":
        return JsonLogFormatter()
    return logging.Formatter(
        "%(asctime)s | %(levelname)s | %(name)s | req=%(request_id)s | %(message)s"
    )


def configure_logging(
    *,
    level: str = "INFO",
    log_format: str = "text",
    log_dir: Path | str | None = None,
) -> logging.Logger:
    """Configure and return the application logger without duplicating handlers."""
    logger = logging.getLogger("smartreco")
    resolved_level = getattr(logging, level.upper(), logging.INFO)
    logger.setLevel(resolved_level)
    logger.propagate = False

    formatter = _build_formatter(log_format)
    request_filter = _RequestIdFilter()
    logger.handlers.clear()

    if sys.stdout is not None:
        stream_handler = logging.StreamHandler(sys.stdout)
        stream_handler.setLevel(resolved_level)
        stream_handler.addFilter(request_filter)
        stream_handler.setFormatter(formatter)
        logger.addHandler(stream_handler)

    if log_dir is not None:
        target_dir = Path(log_dir)
        target_dir.mkdir(parents=True, exist_ok=True)
        file_handler = RotatingFileHandler(
            target_dir / "backend.log",
            maxBytes=5_000_000,
            backupCount=3,
            encoding="utf-8",
        )
        file_handler.setLevel(resolved_level)
        file_handler.addFilter(request_filter)
        file_handler.setFormatter(formatter)
        logger.addHandler(file_handler)

    return logger
