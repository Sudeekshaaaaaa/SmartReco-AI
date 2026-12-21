"""Wishlist business logic."""

from sqlalchemy.orm import Session

from backend.models.user import User
from backend.repositories import interaction_repo, product_repo, wishlist_repo
from backend.schemas.wishlist import WishlistItemResponse
from backend.services.interaction_service import record_system_interaction
from backend.services.product_service import _enrich_products


class DuplicateWishlistError(ValueError):
    """Raised when a product is already in the user's wishlist."""


def get_wishlist(db: Session, *, current_user: User) -> list[WishlistItemResponse]:
    """Return active products in the authenticated user's wishlist."""
    items = wishlist_repo.list_user_wishlist(db, user_id=current_user.id)
    if not items:
        return []
    enriched = _enrich_products(db, [item.product for item in items])
    product_map = {prod.id: prod for prod in enriched}
    return [
        WishlistItemResponse(
            id=item.id,
            user_id=item.user_id,
            product_id=item.product_id,
            created_at=item.created_at,
            product=product_map[item.product_id],
        )
        for item in items
        if item.product_id in product_map
    ]


def add_to_wishlist(
    db: Session, *, current_user: User, product_id: int
) -> WishlistItemResponse:
    """Add an active product to the user's wishlist, preventing duplicates."""
    product = product_repo.get_product_by_id(db, product_id)
    if product is None:
        raise LookupError("Product not found")

    if wishlist_repo.find_wishlist_item(
        db, user_id=current_user.id, product_id=product_id
    ):
        raise DuplicateWishlistError("Product is already in your wishlist.")

    item = wishlist_repo.create_wishlist_item(
        db, user_id=current_user.id, product_id=product_id
    )

    if (
        interaction_repo.find_existing_interaction(
            db,
            user_id=current_user.id,
            product_id=product_id,
            interaction_type="wishlist",
        )
        is None
    ):
        record_system_interaction(
            db,
            user_id=current_user.id,
            product_id=product_id,
            interaction_type="wishlist",
        )

    enriched = _enrich_products(db, [product])[0]
    return WishlistItemResponse(
        id=item.id,
        user_id=item.user_id,
        product_id=item.product_id,
        created_at=item.created_at,
        product=enriched,
    )


def remove_from_wishlist(
    db: Session, *, current_user: User, product_id: int
) -> None:
    """Remove a product from the user's wishlist."""
    item = wishlist_repo.find_wishlist_item(
        db, user_id=current_user.id, product_id=product_id
    )
    if item is None:
        raise LookupError("Wishlist item not found")
    wishlist_repo.delete_wishlist_item(db, item)
