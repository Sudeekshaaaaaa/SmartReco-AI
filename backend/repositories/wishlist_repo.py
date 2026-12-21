"""Wishlist data-access repository."""

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from backend.models.product import Product
from backend.models.wishlist import WishlistItem


def find_wishlist_item(
    db: Session, *, user_id: int, product_id: int
) -> WishlistItem | None:
    """Return a wishlist row if it already exists."""
    stmt = select(WishlistItem).where(
        WishlistItem.user_id == user_id,
        WishlistItem.product_id == product_id,
    )
    return db.scalar(stmt)


def list_user_wishlist(db: Session, *, user_id: int) -> list[WishlistItem]:
    """Return active-product wishlist entries for a user newest-first."""
    stmt = (
        select(WishlistItem)
        .options(joinedload(WishlistItem.product))
        .join(Product, WishlistItem.product_id == Product.id)
        .where(
            WishlistItem.user_id == user_id,
            Product.is_active.is_(True),
        )
        .order_by(WishlistItem.created_at.desc(), WishlistItem.id.desc())
    )
    return list(db.scalars(stmt).all())


def create_wishlist_item(
    db: Session, *, user_id: int, product_id: int
) -> WishlistItem:
    """Persist a new wishlist entry."""
    item = WishlistItem(user_id=user_id, product_id=product_id)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def delete_wishlist_item(db: Session, item: WishlistItem) -> None:
    """Delete a wishlist entry."""
    db.delete(item)
    db.commit()
