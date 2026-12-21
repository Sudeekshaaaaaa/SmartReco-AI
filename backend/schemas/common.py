"""Shared API response and pagination schemas."""

from typing import Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class ErrorResponse(BaseModel):
    """Consistent error payload returned by exception handlers."""

    detail: str
    code: str | None = None


class PaginatedResponse(BaseModel, Generic[T]):
    """Standard paginated list envelope."""

    items: list[T]
    total: int
    page: int
    page_size: int
    total_pages: int
