"""Payment gateway configuration, initiation, verification, and webhook schemas."""

from decimal import Decimal

from pydantic import BaseModel, Field

from backend.schemas.order import OrderCreateRequest, OrderResponse


class PaymentConfigResponse(BaseModel):
    """Public capability flags for checkout payment options."""

    cod_enabled: bool = True
    online_payment_configured: bool = False
    provider: str | None = None
    mode: str = "unconfigured"
    key_id: str | None = None
    message: str


class OnlinePaymentInitiateRequest(OrderCreateRequest):
    """Checkout payload to create a pending order and gateway order in sandbox/live mode."""

    payment_method: str = Field(default="online", pattern="^online$")


class OnlinePaymentInitiateResponse(BaseModel):
    """Order + gateway order reference for client checkout modal."""

    order: OrderResponse
    provider: str
    mode: str
    key_id: str
    gateway_order_id: str
    amount: Decimal
    amount_paise: int
    currency: str


class OnlinePaymentVerifyRequest(BaseModel):
    """Gateway callback signature payload verified via HMAC on the backend."""

    order_id: int = Field(gt=0)
    gateway_order_id: str = Field(min_length=3, max_length=120)
    gateway_payment_id: str = Field(min_length=3, max_length=120)
    gateway_signature: str = Field(min_length=10, max_length=256)


class OnlinePaymentFailureRequest(BaseModel):
    """Payload to record an online payment failure or customer dismissal."""

    order_id: int = Field(gt=0)
    gateway_payment_id: str | None = Field(default=None, max_length=120)
    error_code: str | None = Field(default=None, max_length=80)
    error_description: str | None = Field(default=None, max_length=300)
    reason: str | None = Field(default=None, max_length=300)
    cancelled_by_user: bool = False
    cancel_order: bool = False
