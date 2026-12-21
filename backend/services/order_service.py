"""Transactional order creation, lifecycle management, and reorder service."""

from datetime import datetime, timezone
from decimal import Decimal
import secrets

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from backend.models.interaction import Interaction
from backend.models.order import Order, OrderItem, OrderStatusHistory
from backend.models.payment import Payment
from backend.models.product import Product
from backend.models.user import User
from backend.repositories import cart_repo, interaction_repo, order_repo, product_repo
from backend.schemas.order import OrderCreateRequest
from backend.services.cart_service import add_to_cart, get_cart_summary
from backend.services.payment_service import (
    PaymentNotConfiguredError,
    is_online_payment_configured,
)
from backend.services.pricing_service import (
    compute_mrp_from_price,
    compute_shipping_charge,
    quantize_money,
)

VALID_STATUS_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"confirmed", "processing", "cancelled"},
    "confirmed": {"processing", "shipped", "cancelled"},
    "processing": {"shipped", "cancelled"},
    "shipped": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
}

CUSTOMER_CANCELLABLE_STATUSES = {"pending", "confirmed"}


def _generate_order_number(db: Session) -> str:
    """Generate a unique, human-readable order number like SR-20261218-A1B2C3."""
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    for _ in range(10):
        candidate = f"SR-{date_part}-{secrets.token_hex(3).upper()}"
        if not order_repo.order_number_exists(db, candidate):
            return candidate
    return f"SR-{date_part}-{secrets.token_hex(5).upper()}"


def _format_shipping_address(data: OrderCreateRequest) -> str | None:
    if data.shipping_address:
        return data.shipping_address
    parts = [
        data.address_line1,
        data.address_line2,
        data.city,
        data.state,
        data.postal_code,
        data.country,
    ]
    cleaned = [p.strip() for p in parts if p and p.strip()]
    return ", ".join(cleaned) if cleaned else None


def create_order(
    db: Session,
    *,
    current_user: User,
    data: OrderCreateRequest,
) -> Order:
    """Create an order inside a database transaction with stock and price snapshots."""
    if data.idempotency_key:
        existing = order_repo.find_by_idempotency_key(
            db, user_id=current_user.id, idempotency_key=data.idempotency_key
        )
        if existing is not None:
            return existing

    if data.payment_method == "online" and not is_online_payment_configured():
        raise PaymentNotConfiguredError(
            "Online payment gateway is not configured in this environment. Please use Cash on Delivery (COD)."
        )

    use_cart = data.items is None
    if data.items is not None and len(data.items) == 0:
        raise ValueError("Order must include at least one item.")

    try:
        if use_cart:
            cart_items = cart_repo.list_user_cart(db, user_id=current_user.id)
            if not cart_items:
                raise ValueError("Your cart is empty.")
            requested_lines = [
                (item.product_id, item.quantity) for item in cart_items
            ]
        else:
            merged: dict[int, int] = {}
            for line in data.items or []:
                merged[line.product_id] = merged.get(line.product_id, 0) + line.quantity
            requested_lines = list(merged.items())

        order_items: list[OrderItem] = []
        subtotal_amount = Decimal("0.00")
        mrp_subtotal = Decimal("0.00")

        for product_id, quantity in requested_lines:
            product = product_repo.get_product_by_id(db, product_id)
            if product is None:
                raise LookupError(f"Product {product_id} is unavailable.")

            # Atomic conditional stock decrement to prevent stock race conditions
            update_result = db.execute(
                update(Product)
                .where(
                    Product.id == product.id,
                    Product.is_active.is_(True),
                    Product.stock >= quantity,
                )
                .values(stock=Product.stock - quantity)
            )
            if update_result.rowcount != 1:
                db.refresh(product)
                raise ValueError(
                    f"Insufficient stock for {product.name}: {product.stock} available."
                )

            unit_price = quantize_money(product.price)
            discount_pct = int(product.discount_percentage or 0)
            mrp_unit = compute_mrp_from_price(unit_price, discount_pct)
            line_total = quantize_money(unit_price * quantity)
            subtotal_amount += line_total
            mrp_subtotal += quantize_money((mrp_unit or unit_price) * quantity)

            order_items.append(
                OrderItem(
                    product_id=product.id,
                    product_name_snapshot=product.name,
                    product_brand_snapshot=product.brand,
                    product_category_snapshot=product.category,
                    product_image_snapshot=product.image_url,
                    mrp_snapshot=mrp_unit,
                    discount_percentage_snapshot=discount_pct,
                    unit_price_snapshot=unit_price,
                    quantity=quantity,
                    line_total=line_total,
                )
            )

        subtotal_amount = quantize_money(subtotal_amount)
        discount_amount = quantize_money(max(Decimal("0.00"), mrp_subtotal - subtotal_amount))
        shipping_charge = compute_shipping_charge(subtotal_amount)
        total_amount = quantize_money(subtotal_amount + shipping_charge)
        order_number = _generate_order_number(db)

        order = Order(
            order_number=order_number,
            user_id=current_user.id,
            idempotency_key=data.idempotency_key,
            status="pending",
            subtotal_amount=subtotal_amount,
            discount_amount=discount_amount,
            shipping_charge=shipping_charge,
            total_amount=total_amount,
            payment_method=data.payment_method,
            payment_status="pending",
            recipient_name=data.recipient_name or current_user.full_name,
            recipient_phone=data.recipient_phone or current_user.phone,
            recipient_email=data.recipient_email or current_user.email,
            address_line1=data.address_line1 or current_user.default_address_line1,
            address_line2=data.address_line2 or current_user.default_address_line2,
            city=data.city or current_user.default_city,
            state=data.state or current_user.default_state,
            postal_code=data.postal_code or current_user.default_postal_code,
            country=data.country or current_user.default_country or "India",
            shipping_address=_format_shipping_address(data),
            notes=data.notes,
            items=order_items,
        )
        db.add(order)
        db.flush()

        db.add(
            Payment(
                order_id=order.id,
                user_id=current_user.id,
                payment_method=data.payment_method,
                provider="razorpay" if data.payment_method == "online" else "cod",
                amount=total_amount,
                currency="INR",
                status="pending",
                signature_verified=False,
            )
        )

        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=None,
                to_status="pending",
                changed_by_user_id=current_user.id,
                note=(
                    "Order placed via Cash on Delivery (COD)"
                    if data.payment_method == "cod"
                    else "Order created awaiting online payment verification"
                ),
            )
        )

        # Record genuine purchase interactions immediately for COD;
        # online orders record purchase interactions upon verified payment completion.
        if data.payment_method == "cod":
            for line in order_items:
                db.add(
                    Interaction(
                        user_id=current_user.id,
                        product_id=line.product_id,
                        interaction_type="purchase",
                        rating=None,
                    )
                )

        if use_cart:
            cart_repo.clear_user_cart(db, user_id=current_user.id, commit=False)

        db.commit()
        return order_repo.get_order_by_id(db, order.id)  # type: ignore[return-value]

    except Exception:
        db.rollback()
        raise


def get_customer_orders(
    db: Session,
    *,
    current_user: User,
    status: str | None = None,
) -> list[Order]:
    """List orders belonging to the authenticated customer."""
    return order_repo.list_user_orders(db, user_id=current_user.id, status=status)


def get_all_orders_admin(
    db: Session,
    *,
    search: str | None = None,
    status: str | None = None,
    payment_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> list[Order]:
    """List all orders for admin management with optional search/filter criteria."""
    return order_repo.list_all_orders(
        db,
        search=search,
        status=status,
        payment_status=payment_status,
        date_from=date_from,
        date_to=date_to,
    )


def get_admin_order_stats(db: Session) -> dict:
    """Compute live order status counts and paid vs pending COD revenue."""
    status_rows = db.execute(
        select(Order.status, func.count(Order.id)).group_by(Order.status)
    ).all()
    counts = {str(st): int(cnt) for st, cnt in status_rows}
    total_orders = sum(counts.values())

    total_rev_raw = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(
                Order.status != "cancelled"
            )
        )
        or 0
    )
    paid_rev_raw = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(
                Order.status != "cancelled",
                Order.payment_status == "completed",
            )
        )
        or 0
    )
    pending_cod_raw = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(
                Order.status != "cancelled",
                Order.payment_method == "cod",
                Order.payment_status == "pending",
            )
        )
        or 0
    )

    return {
        "total_orders": total_orders,
        "pending_orders": counts.get("pending", 0),
        "confirmed_orders": counts.get("confirmed", 0),
        "processing_orders": counts.get("processing", 0),
        "shipped_orders": counts.get("shipped", 0),
        "delivered_orders": counts.get("delivered", 0),
        "cancelled_orders": counts.get("cancelled", 0),
        "total_revenue": round(float(total_rev_raw), 2),
        "paid_revenue": round(float(paid_rev_raw), 2),
        "pending_cod_amount": round(float(pending_cod_raw), 2),
    }


def get_order_for_user(
    db: Session, *, order_id: int, current_user: User
) -> Order:
    """Fetch an order, enforcing owner or admin authorization."""
    order = order_repo.get_order_by_id(db, order_id)
    if order is None:
        raise LookupError("Order not found")
    if current_user.role != "admin" and order.user_id != current_user.id:
        raise PermissionError("You do not have access to this order.")
    return order


def update_order_status(
    db: Session,
    *,
    order_id: int,
    new_status: str,
    current_user: User,
    note: str | None = None,
) -> Order:
    """Update order status with transition validation, audit history, and stock restoration."""
    order = order_repo.get_order_by_id(db, order_id)
    if order is None:
        raise LookupError("Order not found")

    if current_user.role != "admin":
        if order.user_id != current_user.id:
            raise PermissionError("You do not have access to this order.")
        if new_status != "cancelled" or order.status not in CUSTOMER_CANCELLABLE_STATUSES:
            raise PermissionError(
                "Customers can only cancel their own pending or confirmed orders."
            )

    if new_status == order.status:
        return order

    allowed = VALID_STATUS_TRANSITIONS.get(order.status, set())
    if new_status not in allowed:
        raise ValueError(
            f"Cannot transition order from '{order.status}' to '{new_status}'."
        )

    previous_status = order.status
    try:
        if new_status == "cancelled":
            for item in order.items:
                db.execute(
                    update(Product)
                    .where(Product.id == item.product_id)
                    .values(stock=Product.stock + item.quantity)
                )
                interaction_repo.delete_matching_interactions(
                    db,
                    user_id=order.user_id,
                    product_id=item.product_id,
                    interaction_type="purchase",
                    limit=1,
                    commit=False,
                )

            if order.payment_status == "completed":
                order.payment_status = "refunded"
                if order.payment is not None:
                    order.payment.status = "refunded"
            else:
                order.payment_status = "cancelled"
                if order.payment is not None:
                    order.payment.status = "cancelled"

        order.status = new_status
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                from_status=previous_status,
                to_status=new_status,
                changed_by_user_id=current_user.id,
                note=(
                    note.strip()
                    if note and note.strip()
                    else f"Status changed from {previous_status} to {new_status}"
                ),
            )
        )
        db.commit()
        return order_repo.get_order_by_id(db, order.id)  # type: ignore[return-value]
    except Exception:
        db.rollback()
        raise


def update_order_payment_status(
    db: Session,
    *,
    order_id: int,
    payment_status: str,
    admin_user: User,
    note: str | None = None,
) -> Order:
    """Authorized admin workflow to record COD collection completion or payment reconciliation."""
    order = order_repo.get_order_by_id(db, order_id)
    if order is None:
        raise LookupError("Order not found")

    if order.status == "cancelled" and payment_status == "completed":
        raise ValueError("Cannot mark payment completed for a cancelled order.")

    if payment_status == "refunded" and order.payment_status != "completed":
        raise ValueError("Only completed payments can be marked as refunded.")

    if payment_status == order.payment_status:
        return order

    now = datetime.now(timezone.utc)
    order.payment_status = payment_status
    if order.payment is not None:
        order.payment.status = payment_status
        if payment_status == "completed":
            order.payment.verified_at = now
            order.payment.failure_reason = None
        elif payment_status == "failed" and note:
            order.payment.failure_reason = note.strip()

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=order.status,
            to_status=order.status,
            changed_by_user_id=admin_user.id,
            note=(
                note.strip()
                if note and note.strip()
                else f"Payment status updated to {payment_status}"
            ),
        )
    )
    db.commit()
    return order_repo.get_order_by_id(db, order.id)  # type: ignore[return-value]


def reorder_order_items(
    db: Session,
    *,
    order_id: int,
    current_user: User,
) -> dict:
    """Add active, in-stock items from an existing customer order back to cart."""
    order = get_order_for_user(db, order_id=order_id, current_user=current_user)
    added_count = 0
    skipped_items: list[str] = []

    for item in order.items:
        product = product_repo.get_product_by_id(db, item.product_id)
        if product is None:
            skipped_items.append(
                f"{item.product_name_snapshot} (no longer available)"
            )
            continue
        if product.stock <= 0:
            skipped_items.append(f"{product.name} (out of stock)")
            continue

        existing_cart = cart_repo.find_cart_item(
            db, user_id=current_user.id, product_id=product.id
        )
        already_in_cart = existing_cart.quantity if existing_cart else 0
        remaining_allowable = max(0, product.stock - already_in_cart)
        qty_to_add = min(item.quantity, remaining_allowable)
        if qty_to_add <= 0:
            skipped_items.append(
                f"{product.name} (maximum available stock already in cart)"
            )
            continue

        add_to_cart(
            db,
            current_user=current_user,
            product_id=product.id,
            quantity=qty_to_add,
        )
        added_count += 1
        if qty_to_add < item.quantity:
            skipped_items.append(
                f"{product.name} (added {qty_to_add} of {item.quantity} due to stock limit)"
            )

    cart = get_cart_summary(db, current_user=current_user)
    return {
        "cart": cart,
        "added_count": added_count,
        "skipped_items": skipped_items,
    }
