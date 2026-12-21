"""Schemas for customer recently viewed product history."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from backend.schemas.product import ProductResponse


class RecentlyViewedCreateRequest(BaseModel):
    """Payload to record a product view into browsing history."""

    product_id: int = Field(gt=0)


class RecentlyViewedItemResponse(BaseModel):
    """Serialized recently viewed product entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    view_count: int
    first_viewed_at: datetime
    last_viewed_at: datetime
    product: ProductResponse


class RecentlyViewedListResponse(BaseModel):
    """Paginated recently viewed browsing history envelope."""

    items: list[RecentlyViewedItemResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class ClearHistoryResponse(BaseModel):
    """Result summary when clearing browsing history."""

    cleared_count: int
    message: str
