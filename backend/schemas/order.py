"""Order and checkout schemas."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.schemas.cart import CartSummaryResponse

ORDER_STATUS_PATTERN = "^(pending|confirmed|processing|shipped|delivered|cancelled)$"
PAYMENT_METHOD_PATTERN = "^(cod|online)$"
PAYMENT_STATUS_PATTERN = "^(pending|completed|failed|refunded|cancelled)$"


class OrderLineInput(BaseModel):
    """Optional explicit item input when ordering directly without cart."""

    product_id: int = Field(gt=0)
    quantity: int = Field(ge=1, le=100)


class OrderCreateRequest(BaseModel):
    """Payload to place a new order (from cart by default)."""

    shipping_address: str | None = Field(default=None, max_length=500)
    recipient_name: str | None = Field(default=None, max_length=120)
    recipient_phone: str | None = Field(default=None, max_length=20)
    recipient_email: str | None = Field(default=None, max_length=255)
    address_line1: str | None = Field(default=None, max_length=255)
    address_line2: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str | None = Field(default="India", max_length=80)
    payment_method: str = Field(default="cod", pattern=PAYMENT_METHOD_PATTERN)
    idempotency_key: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=500)
    items: list[OrderLineInput] | None = None

    @field_validator(
        "shipping_address",
        "recipient_name",
        "recipient_phone",
        "recipient_email",
        "address_line1",
        "address_line2",
        "city",
        "state",
        "postal_code",
        "country",
        "idempotency_key",
        "notes",
    )
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class OrderStatusUpdateRequest(BaseModel):
    """Payload to update order lifecycle status."""

    status: str = Field(pattern=ORDER_STATUS_PATTERN)
    note: str | None = Field(default=None, max_length=300)


class OrderPaymentUpdateRequest(BaseModel):
    """Admin payload to update payment collection status (e.g. COD collected)."""

    payment_status: str = Field(pattern="^(completed|failed|refunded)$")
    note: str | None = Field(default=None, max_length=300)


class OrderStatusHistoryResponse(BaseModel):
    """Serialized order status transition entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    from_status: str | None
    to_status: str
    changed_by_user_id: int | None
    note: str | None
    created_at: datetime


class PaymentSummaryResponse(BaseModel):
    """Safe payment metadata (never exposes sensitive card details)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    payment_method: str
    provider: str
    gateway_order_id: str | None = None
    gateway_payment_id: str | None = None
    amount: Decimal
    currency: str
    status: str
    signature_verified: bool
    failure_reason: str | None = None
    verified_at: datetime | None = None
    created_at: datetime


class OrderItemResponse(BaseModel):
    """Serialized order line item with purchase-time price snapshot."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    product_name_snapshot: str
    product_brand_snapshot: str | None = None
    product_category_snapshot: str | None = None
    product_image_snapshot: str | None = None
    mrp_snapshot: Decimal | None = None
    discount_percentage_snapshot: int = 0
    unit_price_snapshot: Decimal
    quantity: int
    line_total: Decimal


class OrderResponse(BaseModel):
    """Serialized customer order with pricing, shipping, payment, and tracking."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    order_number: str | None = None
    user_id: int
    customer_name: str | None = None
    customer_email: str | None = None
    status: str
    subtotal_amount: Decimal = Decimal("0.00")
    discount_amount: Decimal = Decimal("0.00")
    shipping_charge: Decimal = Decimal("0.00")
    total_amount: Decimal
    payment_method: str = "cod"
    payment_status: str = "pending"
    recipient_name: str | None = None
    recipient_phone: str | None = None
    recipient_email: str | None = None
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None
    country: str | None = None
    shipping_address: str | None
    notes: str | None
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemResponse]
    status_history: list[OrderStatusHistoryResponse] = Field(default_factory=list)
    payment: PaymentSummaryResponse | None = None


class ReorderResponse(BaseModel):
    """Result of re-adding items from a past order into the shopping cart."""

    cart: CartSummaryResponse
    added_count: int
    skipped_items: list[str] = Field(default_factory=list)


class AdminOrderStatsResponse(BaseModel):
    """Aggregated order & revenue KPIs for admin order management."""

    total_orders: int
    pending_orders: int
    confirmed_orders: int
    processing_orders: int
    shipped_orders: int
    delivered_orders: int
    cancelled_orders: int
    total_revenue: float
    paid_revenue: float
    pending_cod_amount: float
