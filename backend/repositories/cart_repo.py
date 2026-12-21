"""Shopping cart data-access repository."""

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from backend.models.cart import CartItem


def find_cart_item(
    db: Session, *, user_id: int, product_id: int
) -> CartItem | None:
    """Return an existing cart line item for a user and product."""
    stmt = select(CartItem).where(
        CartItem.user_id == user_id,
        CartItem.product_id == product_id,
    )
    return db.scalar(stmt)


def list_user_cart(db: Session, *, user_id: int) -> list[CartItem]:
    """Return all cart items with eager-loaded products."""
    stmt = (
        select(CartItem)
        .options(joinedload(CartItem.product))
        .where(CartItem.user_id == user_id)
        .order_by(CartItem.created_at.asc(), CartItem.id.asc())
    )
    return list(db.scalars(stmt).all())


def create_cart_item(
    db: Session, *, user_id: int, product_id: int, quantity: int
) -> CartItem:
    """Insert a new cart item."""
    item = CartItem(user_id=user_id, product_id=product_id, quantity=quantity)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def save_cart_item(db: Session, item: CartItem) -> CartItem:
    """Commit updates to a cart line item."""
    db.commit()
    db.refresh(item)
    return item


def delete_cart_item(db: Session, item: CartItem) -> None:
    """Remove a cart line item."""
    db.delete(item)
    db.commit()


def clear_user_cart(db: Session, *, user_id: int, commit: bool = True) -> None:
    """Remove all cart items for a user."""
    db.execute(delete(CartItem).where(CartItem.user_id == user_id))
    if commit:
        db.commit()
