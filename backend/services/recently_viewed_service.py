"""Business logic for customer recently viewed product browsing history."""

from sqlalchemy.orm import Session

from backend.models.user import User
from backend.repositories import product_repo, recently_viewed_repo
from backend.schemas.recently_viewed import (
    ClearHistoryResponse,
    RecentlyViewedItemResponse,
    RecentlyViewedListResponse,
)
from backend.services.product_service import _enrich_products


def record_product_view(
    db: Session,
    *,
    current_user: User,
    product_id: int,
) -> RecentlyViewedItemResponse:
    """Validate active product and record/refresh a deduplicated recently viewed entry."""
    product = product_repo.get_product_by_id(db, product_id, include_inactive=False)
    if product is None:
        raise LookupError("Product not found")

    entry = recently_viewed_repo.upsert_view(
        db,
        user_id=current_user.id,
        product_id=product_id,
    )
    enriched = _enrich_products(db, [product])[0]
    return RecentlyViewedItemResponse(
        id=entry.id,
        product_id=entry.product_id,
        view_count=entry.view_count,
        first_viewed_at=entry.first_viewed_at,
        last_viewed_at=entry.last_viewed_at,
        product=enriched,
    )


def upsert_recently_viewed_quiet(
    db: Session,
    *,
    user_id: int,
    product_id: int,
) -> None:
    """Sync a product view into recently_viewed_products without failing caller flows."""
    product = product_repo.get_product_by_id(db, product_id, include_inactive=False)
    if product is None:
        return
    recently_viewed_repo.upsert_view(
        db,
        user_id=user_id,
        product_id=product_id,
    )


def get_recently_viewed(
    db: Session,
    *,
    user_id: int,
    page: int = 1,
    page_size: int = 12,
) -> RecentlyViewedListResponse:
    """Return active recently viewed products in reverse chronological order."""
    entries, total, total_pages = recently_viewed_repo.list_user_recently_viewed(
        db,
        user_id=user_id,
        page=page,
        page_size=page_size,
    )
    if not entries:
        return RecentlyViewedListResponse(
            items=[],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    enriched_products = _enrich_products(db, [entry.product for entry in entries])
    product_map = {p.id: p for p in enriched_products}
    items = [
        RecentlyViewedItemResponse(
            id=entry.id,
            product_id=entry.product_id,
            view_count=entry.view_count,
            first_viewed_at=entry.first_viewed_at,
            last_viewed_at=entry.last_viewed_at,
            product=product_map[entry.product_id],
        )
        for entry in entries
        if entry.product_id in product_map
    ]
    return RecentlyViewedListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def remove_recently_viewed_item(
    db: Session,
    *,
    user_id: int,
    product_id: int,
) -> None:
    """Remove a single browsing history entry owned by the authenticated user."""
    deleted = recently_viewed_repo.delete_entry(
        db, user_id=user_id, product_id=product_id
    )
    if not deleted:
        raise LookupError("Recently viewed item not found")


def clear_recently_viewed_history(
    db: Session,
    *,
    user_id: int,
) -> ClearHistoryResponse:
    """Clear all recently viewed entries for the authenticated user."""
    cleared = recently_viewed_repo.clear_user_history(db, user_id=user_id)
    return ClearHistoryResponse(
        cleared_count=cleared,
        message=f"Cleared {cleared} recently viewed item(s) from your browsing history.",
    )
