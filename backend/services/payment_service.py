"""Payment gateway configuration, Razorpay sandbox integration, and verification."""

from datetime import datetime, timezone
from decimal import Decimal
import hashlib
import hmac
import json
import logging

import httpx
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.models.interaction import Interaction
from backend.models.order import Order, OrderStatusHistory
from backend.models.payment import Payment
from backend.models.product import Product
from backend.repositories import interaction_repo, order_repo

logger = logging.getLogger(__name__)


class PaymentNotConfiguredError(RuntimeError):
    """Raised when online payment is attempted without gateway credentials."""


class PaymentVerificationError(ValueError):
    """Raised when gateway signature, amount, or order verification fails."""


def is_online_payment_configured() -> bool:
    """Return True only when real gateway credentials are configured in settings."""
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def _gateway_mode() -> str:
    if not is_online_payment_configured():
        return "unconfigured"
    if (settings.RAZORPAY_KEY_ID or "").startswith("rzp_live_"):
        return "live"
    return "sandbox"


def get_payment_config() -> dict:
    """Return safe public payment configuration flags for checkout UI."""
    configured = is_online_payment_configured()
    mode = _gateway_mode()
    return {
        "cod_enabled": True,
        "online_payment_configured": configured,
        "provider": "razorpay" if configured else None,
        "mode": mode,
        "key_id": settings.RAZORPAY_KEY_ID if configured else None,
        "message": (
            f"Razorpay ({mode}) online payment and Cash on Delivery (COD) are available."
            if configured
            else "Online payment gateway is not configured in this environment. Cash on Delivery (COD) is active."
        ),
    }


def _create_razorpay_order_remote(
    *,
    amount_paise: int,
    currency: str,
    receipt: str,
    notes: dict[str, str],
) -> dict:
    """Create an order via Razorpay Orders API using configured credentials."""
    if not is_online_payment_configured():
        raise PaymentNotConfiguredError(
            "Online payment gateway is not configured. Please use Cash on Delivery (COD)."
        )

    response = httpx.post(
        "https://api.razorpay.com/v1/orders",
        auth=(settings.RAZORPAY_KEY_ID or "", settings.RAZORPAY_KEY_SECRET or ""),
        json={
            "amount": amount_paise,
            "currency": currency,
            "receipt": receipt,
            "notes": notes,
        },
        timeout=15.0,
    )
    if response.status_code not in (200, 201):
        logger.error(
            "Razorpay order creation failed",
            extra={"status_code": response.status_code},
        )
        raise RuntimeError(
            "Unable to initialize online payment session with gateway. Please try again or use COD."
        )
    return response.json()


def attach_gateway_order(
    db: Session,
    *,
    order: Order,
) -> dict:
    """Initialize a Razorpay sandbox/live order for a pending online payment order."""
    if not is_online_payment_configured():
        raise PaymentNotConfiguredError(
            "Online payment gateway is not configured. Please use Cash on Delivery (COD)."
        )

    payment = order.payment
    if payment is None:
        raise ValueError("Order payment record not found.")

    if payment.status == "completed":
        raise ValueError("This order has already been paid.")

    amount_paise = int((Decimal(order.total_amount) * 100).to_integral_value())
    if amount_paise <= 0:
        raise ValueError("Payment amount must be greater than zero.")

    if not payment.gateway_order_id:
        gateway_payload = _create_razorpay_order_remote(
            amount_paise=amount_paise,
            currency=payment.currency,
            receipt=order.order_number or f"ORD-{order.id}",
            notes={"order_id": str(order.id), "order_number": order.order_number or ""},
        )
        gateway_order_id = str(gateway_payload["id"])
        payment.gateway_order_id = gateway_order_id
        payment.provider = "razorpay"
        db.commit()
        db.refresh(payment)

    return {
        "order": order_repo.get_order_by_id(db, order.id),
        "provider": "razorpay",
        "mode": _gateway_mode(),
        "key_id": settings.RAZORPAY_KEY_ID or "",
        "gateway_order_id": payment.gateway_order_id,
        "amount": Decimal(order.total_amount),
        "amount_paise": amount_paise,
        "currency": payment.currency,
    }


def _compute_razorpay_signature(
    gateway_order_id: str,
    gateway_payment_id: str,
    secret: str,
) -> str:
    payload = f"{gateway_order_id}|{gateway_payment_id}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def _record_verified_purchase_interactions(db: Session, order: Order) -> None:
    """Record purchase interactions once an online order payment is verified."""
    for item in order.items:
        existing = interaction_repo.find_existing_interaction(
            db,
            user_id=order.user_id,
            product_id=item.product_id,
            interaction_type="purchase",
        )
        if existing is None or (
            existing.created_at is not None
            and order.created_at is not None
            and existing.created_at < order.created_at
        ):
            db.add(
                Interaction(
                    user_id=order.user_id,
                    product_id=item.product_id,
                    interaction_type="purchase",
                    rating=None,
                )
            )


def retry_online_payment_order(
    db: Session,
    *,
    order_id: int,
    user_id: int,
) -> dict:
    """Re-open Razorpay sandbox checkout for an unpaid online order."""
    order = order_repo.get_order_by_id(db, order_id)
    if order is None:
        raise LookupError("Order not found")
    if order.user_id != user_id:
        raise PermissionError("You do not have access to this order.")
    if order.payment_method != "online":
        raise ValueError("This order is not configured for online payment.")
    if order.status == "cancelled":
        raise ValueError("Cannot retry payment for a cancelled order.")
    if order.payment_status == "completed":
        raise ValueError("This order has already been paid.")

    return attach_gateway_order(db, order=order)


def record_online_payment_failure(
    db: Session,
    *,
    user_id: int,
    order_id: int,
    gateway_payment_id: str | None = None,
    error_code: str | None = None,
    error_description: str | None = None,
    reason: str | None = None,
    cancelled_by_user: bool = False,
    cancel_order: bool = False,
) -> Order:
    """Record payment gateway failure or customer modal dismissal safely."""
    order = order_repo.get_order_by_id(db, order_id)
    if order is None:
        raise LookupError("Order not found")
    if order.user_id != user_id:
        raise PermissionError("You do not have access to this order.")
    if order.payment_method != "online":
        raise ValueError("This order is not configured for online payment.")

    payment = order.payment
    if payment is None:
        raise LookupError("Payment record not found.")

    if payment.status == "completed":
        raise ValueError("Cannot mark a completed payment as failed or cancelled.")

    detail = (
        reason
        or error_description
        or ("Payment cancelled by customer" if cancelled_by_user else "Payment failed at gateway")
    )
    if error_code:
        detail = f"[{error_code}] {detail}"

    if gateway_payment_id and not payment.gateway_payment_id:
        duplicate = db.scalar(
            select(Payment).where(Payment.gateway_payment_id == gateway_payment_id)
        )
        if duplicate is None:
            payment.gateway_payment_id = gateway_payment_id

    payment.status = "cancelled" if (cancelled_by_user and cancel_order) else "failed"
    payment.failure_reason = detail[:300]
    order.payment_status = payment.status

    if cancel_order and order.status in {"pending", "confirmed"}:
        prev_status = order.status
        for item in order.items:
            db.execute(
                update(Product)
                .where(Product.id == item.product_id)
                .values(stock=Product.stock + item.quantity)
            )
        order.status = "cancelled"
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=prev_status,
                to_status="cancelled",
                changed_by_user_id=user_id,
                note=detail[:300],
            )
        )
    else:
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=order.status,
                to_status=order.status,
                changed_by_user_id=user_id,
                note=detail[:300],
            )
        )

    db.commit()
    return order_repo.get_order_by_id(db, order.id)  # type: ignore[return-value]


def verify_online_payment_callback(
    db: Session,
    *,
    user_id: int,
    order_id: int,
    gateway_order_id: str,
    gateway_payment_id: str,
    gateway_signature: str,
) -> Order:
    """Verify Razorpay HMAC-SHA256 payment signature, order ownership, and idempotency."""
    if not is_online_payment_configured():
        raise PaymentNotConfiguredError(
            "Online payment gateway is not configured."
        )

    order = order_repo.get_order_by_id(db, order_id)
    if order is None:
        raise LookupError("Order not found")
    if order.user_id != user_id:
        raise PermissionError("You do not have access to this order.")
    if order.payment_method != "online":
        raise ValueError("This order is not configured for online payment.")
    if order.status == "cancelled":
        raise ValueError("Cannot verify payment for a cancelled order.")

    payment = order.payment
    if payment is None:
        raise LookupError("Payment record not found.")

    if payment.status == "completed":
        if payment.gateway_payment_id == gateway_payment_id:
            return order
        raise ValueError("Payment has already been processed for this order.")

    if not payment.gateway_order_id or payment.gateway_order_id != gateway_order_id:
        raise PaymentVerificationError("Gateway order reference mismatch.")

    duplicate_payment = db.scalar(
        select(Payment).where(Payment.gateway_payment_id == gateway_payment_id)
    )
    if duplicate_payment is not None and duplicate_payment.id != payment.id:
        raise PaymentVerificationError("Duplicate gateway payment reference detected.")

    expected_sig = _compute_razorpay_signature(
        gateway_order_id,
        gateway_payment_id,
        settings.RAZORPAY_KEY_SECRET or "",
    )
    if not hmac.compare_digest(expected_sig, gateway_signature):
        payment.status = "failed"
        payment.failure_reason = "Invalid gateway payment signature."
        order.payment_status = "failed"
        db.commit()
        raise PaymentVerificationError("Invalid payment signature verification.")

    if Decimal(payment.amount) != Decimal(order.total_amount):
        raise PaymentVerificationError("Payment amount mismatch.")

    now = datetime.now(timezone.utc)
    payment.gateway_payment_id = gateway_payment_id
    payment.status = "completed"
    payment.signature_verified = True
    payment.failure_reason = None
    payment.verified_at = now

    order.payment_status = "completed"
    if order.status == "pending":
        order.status = "confirmed"
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status="pending",
                to_status="confirmed",
                changed_by_user_id=user_id,
                note="Online payment verified by gateway signature",
            )
        )

    _record_verified_purchase_interactions(db, order)
    db.commit()
    return order_repo.get_order_by_id(db, order.id)  # type: ignore[return-value]


def handle_razorpay_webhook(
    db: Session,
    *,
    raw_body: bytes,
    webhook_signature: str | None,
) -> dict:
    """Verify Razorpay webhook signature and reconcile payment idempotently."""
    webhook_secret = settings.RAZORPAY_WEBHOOK_SECRET
    if not webhook_secret:
        raise PaymentNotConfiguredError("Webhook secret is not configured.")
    if not webhook_signature:
        raise PaymentVerificationError("Missing webhook signature header.")

    expected = hmac.new(
        webhook_secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, webhook_signature):
        raise PaymentVerificationError("Invalid webhook signature.")

    payload = json.loads(raw_body.decode("utf-8"))
    event_type = payload.get("event")
    entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
    gateway_order_id = entity.get("order_id")
    gateway_payment_id = entity.get("id")
    amount_paise = entity.get("amount")

    if not gateway_order_id:
        return {"status": "ignored", "reason": "No gateway order_id in event"}

    payment = db.scalar(
        select(Payment).where(Payment.gateway_order_id == gateway_order_id)
    )
    if payment is None:
        return {"status": "ignored", "reason": "Unknown gateway order_id"}

    order = order_repo.get_order_by_id(db, payment.order_id)
    if order is None:
        return {"status": "ignored", "reason": "Order not found"}

    expected_paise = int((Decimal(payment.amount) * 100).to_integral_value())
    if amount_paise is not None and int(amount_paise) != expected_paise:
        raise PaymentVerificationError("Webhook payment amount mismatch.")

    if event_type in {"payment.captured", "order.paid"}:
        if payment.status == "completed":
            return {"status": "already_processed", "order_id": order.id}
        payment.gateway_payment_id = gateway_payment_id
        payment.status = "completed"
        payment.signature_verified = True
        payment.failure_reason = None
        payment.verified_at = datetime.now(timezone.utc)
        order.payment_status = "completed"
        if order.status == "pending":
            order.status = "confirmed"
            db.add(
                OrderStatusHistory(
                    order_id=order.id,
                    from_status="pending",
                    to_status="confirmed",
                    changed_by_user_id=None,
                    note="Confirmed via verified payment gateway webhook",
                )
            )
        _record_verified_purchase_interactions(db, order)
        db.commit()
        return {"status": "processed", "order_id": order.id}

    if event_type == "payment.failed":
        if payment.status != "completed":
            payment.status = "failed"
            payment.failure_reason = entity.get("error_description") or "Payment failed"
            order.payment_status = "failed"
            db.commit()
        return {"status": "recorded_failure", "order_id": order.id}

    return {"status": "ignored", "event": event_type}
