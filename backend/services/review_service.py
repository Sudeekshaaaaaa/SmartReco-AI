"""Product ratings and reviews business logic."""

from sqlalchemy.orm import Session

from backend.models.user import User
from backend.repositories import interaction_repo, product_repo, review_repo
from backend.schemas.review import (
    ProductReviewsSummaryResponse,
    ReviewCreateRequest,
    ReviewResponse,
    ReviewUpdateRequest,
)
from backend.services.interaction_service import record_system_interaction


def _sync_rating_interaction(
    db: Session, *, user_id: int, product_id: int, rating: int
) -> None:
    existing = interaction_repo.find_existing_interaction(
        db,
        user_id=user_id,
        product_id=product_id,
        interaction_type="rating",
    )
    if existing is not None:
        existing.rating = float(rating)
        interaction_repo.save_interaction(db, existing)
    else:
        record_system_interaction(
            db,
            user_id=user_id,
            product_id=product_id,
            interaction_type="rating",
            rating=float(rating),
        )


def _to_response(review, user_name: str | None) -> ReviewResponse:
    res = ReviewResponse.model_validate(review)
    res.user_name = user_name
    return res


def get_product_reviews(
    db: Session, *, product_id: int
) -> ProductReviewsSummaryResponse:
    """Return aggregated rating summary and reviews for an active product."""
    product = product_repo.get_product_by_id(db, product_id)
    if product is None:
        raise LookupError("Product not found")

    reviews = review_repo.list_product_reviews(db, product_id=product_id)
    avg_rating, count = review_repo.get_product_rating_summary(
        db, product_id=product_id
    )
    return ProductReviewsSummaryResponse(
        product_id=product_id,
        average_rating=avg_rating,
        review_count=count,
        reviews=[
            _to_response(r, r.user.full_name if r.user else None)
            for r in reviews
        ],
    )


def create_review(
    db: Session, *, current_user: User, data: ReviewCreateRequest
) -> ReviewResponse:
    """Submit a new 1-5 rating and optional review for an active product."""
    product = product_repo.get_product_by_id(db, data.product_id)
    if product is None:
        raise LookupError("Product not found")

    existing = review_repo.find_user_product_review(
        db, user_id=current_user.id, product_id=data.product_id
    )
    if existing is not None:
        raise FileExistsError(
            "You have already reviewed this product. Update your existing review instead."
        )

    review = review_repo.create_review(
        db,
        user_id=current_user.id,
        product_id=data.product_id,
        rating=data.rating,
        comment=data.comment,
    )
    _sync_rating_interaction(
        db, user_id=current_user.id, product_id=data.product_id, rating=data.rating
    )
    return _to_response(review, current_user.full_name)


def update_review(
    db: Session,
    *,
    review_id: int,
    current_user: User,
    data: ReviewUpdateRequest,
) -> ReviewResponse:
    """Update a review owned by the current user."""
    review = review_repo.get_review_by_id(db, review_id)
    if review is None:
        raise LookupError("Review not found")
    if review.user_id != current_user.id:
        raise PermissionError("You can only edit your own reviews.")

    if data.rating is not None:
        review.rating = data.rating
    if "comment" in data.model_fields_set:
        review.comment = data.comment

    saved = review_repo.save_review(db, review)
    _sync_rating_interaction(
        db,
        user_id=current_user.id,
        product_id=saved.product_id,
        rating=saved.rating,
    )
    return _to_response(saved, current_user.full_name)


def delete_review(
    db: Session, *, review_id: int, current_user: User
) -> None:
    """Delete a review (allowed for review owner or administrator) and sync rating interaction."""
    review = review_repo.get_review_by_id(db, review_id)
    if review is None:
        raise LookupError("Review not found")
    if review.user_id != current_user.id and current_user.role != "admin":
        raise PermissionError("You can only delete your own reviews.")

    target_user_id = review.user_id
    target_product_id = review.product_id
    try:
        review_repo.delete_review(db, review, commit=False)
        interaction_repo.delete_matching_interactions(
            db,
            user_id=target_user_id,
            product_id=target_product_id,
            interaction_type="rating",
            commit=False,
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
