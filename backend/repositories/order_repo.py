"""Order data-access repository."""

from datetime import datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from backend.models.order import Order
from backend.models.user import User


def _order_load_options():
    return (
        joinedload(Order.items),
        joinedload(Order.status_history),
        joinedload(Order.payment),
        joinedload(Order.user),
    )


def get_order_by_id(db: Session, order_id: int) -> Order | None:
    """Fetch an order with all line items, status history, payment, and user."""
    stmt = (
        select(Order)
        .options(*_order_load_options())
        .where(Order.id == order_id)
    )
    return db.scalars(stmt).unique().first()


def find_by_idempotency_key(
    db: Session, *, user_id: int, idempotency_key: str
) -> Order | None:
    """Find an existing order created with the same user idempotency key."""
    stmt = (
        select(Order)
        .options(*_order_load_options())
        .where(
            Order.user_id == user_id,
            Order.idempotency_key == idempotency_key,
        )
    )
    return db.scalars(stmt).unique().first()


def order_number_exists(db: Session, order_number: str) -> bool:
    """Check whether an order_number already exists."""
    stmt = select(Order.id).where(Order.order_number == order_number)
    return db.scalar(stmt) is not None


def list_user_orders(
    db: Session,
    *,
    user_id: int,
    status: str | None = None,
) -> list[Order]:
    """List orders for a specific customer newest-first."""
    stmt = (
        select(Order)
        .options(*_order_load_options())
        .where(Order.user_id == user_id)
    )
    if status and status.lower() != "all":
        stmt = stmt.where(Order.status == status.lower())
    stmt = stmt.order_by(Order.created_at.desc(), Order.id.desc())
    return list(db.scalars(stmt).unique().all())


def list_all_orders(
    db: Session,
    *,
    search: str | None = None,
    status: str | None = None,
    payment_status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> list[Order]:
    """List all orders across customers newest-first with optional admin filters."""
    stmt = select(Order).options(*_order_load_options())

    if status and status.lower() != "all":
        stmt = stmt.where(Order.status == status.lower())
    if payment_status and payment_status.lower() != "all":
        stmt = stmt.where(Order.payment_status == payment_status.lower())
    if date_from is not None:
        stmt = stmt.where(Order.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Order.created_at <= date_to)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.outerjoin(User, Order.user_id == User.id).where(
            or_(
                Order.order_number.ilike(pattern),
                Order.recipient_name.ilike(pattern),
                Order.recipient_email.ilike(pattern),
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
            )
        )

    stmt = stmt.order_by(Order.created_at.desc(), Order.id.desc())
    return list(db.scalars(stmt).unique().all())
