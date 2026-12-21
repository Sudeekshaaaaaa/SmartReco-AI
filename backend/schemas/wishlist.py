"""Wishlist schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from backend.schemas.product import ProductResponse


class WishlistAddRequest(BaseModel):
    """Payload to add a product to the customer's wishlist."""

    product_id: int = Field(gt=0)


class WishlistItemResponse(BaseModel):
    """Serialized wishlist entry including product details."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    product_id: int
    created_at: datetime
    product: ProductResponse
