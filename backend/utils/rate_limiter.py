"""Lightweight sliding-window rate limiter for FastAPI endpoints."""

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException, Request, status

from backend.core.config import settings


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter."""

    def __init__(self, max_attempts: int, window_seconds: int) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()
        self.enabled = True

    def check(self, key: str) -> None:
        if not self.enabled or self.max_attempts <= 0:
            return

        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_attempts:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please wait before trying again.",
                )

            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def rate_limit_dependency(limiter: SlidingWindowRateLimiter, scope: str):
    """Return a FastAPI dependency enforcing rate limits per client IP and scope."""

    def _dependency(request: Request) -> None:
        client_host = request.client.host if request.client else "unknown"
        limiter.check(f"{scope}:{client_host}")

    return _dependency


write_rate_limiter = SlidingWindowRateLimiter(
    max_attempts=settings.WRITE_RATE_LIMIT_MAX_ATTEMPTS,
    window_seconds=settings.WRITE_RATE_LIMIT_WINDOW_SECONDS,
)
