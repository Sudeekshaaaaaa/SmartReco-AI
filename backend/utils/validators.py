"""Shared validation helpers."""

from urllib.parse import urlparse


def normalize_email(email: str) -> str:
    """Return a canonical lowercase, trimmed email address."""
    return email.strip().lower()


def validate_http_url(url: str | None) -> str | None:
    """Ensure optional URLs use only http or https schemes."""
    if url is None:
        return None
    cleaned = url.strip()
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL must be a valid http:// or https:// address.")
    return cleaned
