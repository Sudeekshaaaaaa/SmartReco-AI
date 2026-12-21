"""Shopping cart schemas."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from backend.schemas.product import ProductResponse


class CartAddRequest(BaseModel):
    """Payload to add a product quantity to the cart."""

    product_id: int = Field(gt=0)
    quantity: int = Field(default=1, ge=1, le=100)


class CartUpdateRequest(BaseModel):
    """Payload to update a cart line item's quantity."""

    quantity: int = Field(ge=1, le=100)


class CartItemResponse(BaseModel):
    """Serialized cart line item with product details and line total."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    quantity: int
    unit_price: Decimal = Decimal("0.00")
    mrp_price: Decimal | None = None
    line_total: Decimal
    available_stock: int = 0
    stock_warning: str | None = None
    created_at: datetime
    updated_at: datetime
    product: ProductResponse


class CartSummaryResponse(BaseModel):
    """Full shopping cart with calculated subtotal, savings, shipping, and stock warnings."""

    items: list[CartItemResponse]
    total_items: int
    subtotal: Decimal
    mrp_subtotal: Decimal = Decimal("0.00")
    discount_savings: Decimal = Decimal("0.00")
    shipping_charge: Decimal = Decimal("0.00")
    free_shipping_threshold: Decimal = Decimal("999.00")
    total: Decimal
    removed_inactive_count: int = 0
    has_stock_warnings: bool = False
    warnings: list[str] = Field(default_factory=list)
