"""Customer interaction tracking business logic."""

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from backend.models.user import User
from backend.repositories import interaction_repo, product_repo
from backend.schemas.interaction import InteractionCreate, InteractionResponse
from backend.services.recently_viewed_service import upsert_recently_viewed_quiet

RECENT_EVENT_DEDUP_SECONDS = 60


def record_customer_interaction(
    db: Session,
    *,
    current_user: User,
    data: InteractionCreate,
) -> InteractionResponse:
    """Validate and record a user-product interaction for the authenticated user."""
    if data.interaction_type == "purchase":
        raise ValueError(
            "Purchase interactions are recorded automatically during order checkout."
        )

    product = product_repo.get_product_by_id(db, data.product_id)
    if product is None:
        raise LookupError("Product not found")

    # Upsert rating interactions so repeated ratings update rather than sum
    if data.interaction_type == "rating":
        existing_rating = interaction_repo.find_existing_interaction(
            db,
            user_id=current_user.id,
            product_id=data.product_id,
            interaction_type="rating",
        )
        if existing_rating is not None:
            existing_rating.rating = data.rating
            saved = interaction_repo.save_interaction(db, existing_rating)
            return _to_response(saved, product.name, product.category)

    # Avoid duplicate wishlist interaction rows
    if data.interaction_type == "wishlist":
        existing_wish = interaction_repo.find_existing_interaction(
            db,
            user_id=current_user.id,
            product_id=data.product_id,
            interaction_type="wishlist",
        )
        if existing_wish is not None:
            return _to_response(existing_wish, product.name, product.category)

    # Deduplicate rapid repeat view/click events within a short window
    if data.interaction_type in {"view", "click"}:
        latest_event = interaction_repo.find_existing_interaction(
            db,
            user_id=current_user.id,
            product_id=data.product_id,
            interaction_type=data.interaction_type,
        )
        if latest_event is not None and latest_event.created_at is not None:
            ts = (
                latest_event.created_at.replace(tzinfo=timezone.utc)
                if latest_event.created_at.tzinfo is None
                else latest_event.created_at.astimezone(timezone.utc)
            )
            if datetime.now(timezone.utc) - ts < timedelta(
                seconds=RECENT_EVENT_DEDUP_SECONDS
            ):
                if data.interaction_type == "view":
                    upsert_recently_viewed_quiet(
                        db,
                        user_id=current_user.id,
                        product_id=data.product_id,
                    )
                return _to_response(latest_event, product.name, product.category)

    saved = interaction_repo.create_interaction(
        db,
        user_id=current_user.id,
        product_id=data.product_id,
        interaction_type=data.interaction_type,
        rating=data.rating,
    )
    if data.interaction_type == "view":
        upsert_recently_viewed_quiet(
            db,
            user_id=current_user.id,
            product_id=data.product_id,
        )
    return _to_response(saved, product.name, product.category)


def record_system_interaction(
    db: Session,
    *,
    user_id: int,
    product_id: int,
    interaction_type: str,
    rating: float | None = None,
):
    """Internal helper for order checkout, wishlist, and review services."""
    return interaction_repo.create_interaction(
        db,
        user_id=user_id,
        product_id=product_id,
        interaction_type=interaction_type,
        rating=rating,
    )


def get_user_history(
    db: Session,
    *,
    user_id: int,
    interaction_type: str | None = None,
    page: int = 1,
    page_size: int = 50,
) -> list[InteractionResponse]:
    """Return the authenticated user's interaction history with product labels."""
    rows = interaction_repo.list_user_interactions_with_products(
        db,
        user_id=user_id,
        interaction_type=interaction_type,
        page=page,
        page_size=page_size,
    )
    return [
        _to_response(interaction, product_name, product_category)
        for interaction, product_name, product_category in rows
    ]


def get_user_summary(db: Session, *, user_id: int) -> dict:
    """Return total and per-type interaction counts for a user."""
    by_type = interaction_repo.get_user_interaction_summary(db, user_id)
    return {
        "total_interactions": sum(by_type.values()),
        "by_type": by_type,
    }


def _to_response(
    interaction,
    product_name: str | None,
    product_category: str | None,
) -> InteractionResponse:
    item = InteractionResponse.model_validate(interaction)
    item.product_name = product_name
    item.product_category = product_category
    return item
