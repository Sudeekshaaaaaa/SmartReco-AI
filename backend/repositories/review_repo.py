"""Review and rating data-access repository."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from backend.models.review import Review


def get_review_by_id(db: Session, review_id: int) -> Review | None:
    """Fetch a review by ID."""
    stmt = (
        select(Review)
        .options(joinedload(Review.user))
        .where(Review.id == review_id)
    )
    return db.scalar(stmt)


def find_user_product_review(
    db: Session, *, user_id: int, product_id: int
) -> Review | None:
    """Fetch a user's existing review for a product."""
    stmt = select(Review).where(
        Review.user_id == user_id,
        Review.product_id == product_id,
    )
    return db.scalar(stmt)


def list_product_reviews(db: Session, *, product_id: int) -> list[Review]:
    """List all reviews for a product newest-first."""
    stmt = (
        select(Review)
        .options(joinedload(Review.user))
        .where(Review.product_id == product_id)
        .order_by(Review.created_at.desc(), Review.id.desc())
    )
    return list(db.scalars(stmt).all())


def get_product_rating_summary(
    db: Session, *, product_id: int
) -> tuple[float | None, int]:
    """Return (average_rating, review_count) for a product."""
    avg_val, count_val = db.execute(
        select(func.avg(Review.rating), func.count(Review.id)).where(
            Review.product_id == product_id
        )
    ).one()
    count_int = int(count_val or 0)
    avg_float = round(float(avg_val), 2) if avg_val is not None else None
    return avg_float, count_int


def create_review(
    db: Session,
    *,
    user_id: int,
    product_id: int,
    rating: int,
    comment: str | None,
) -> Review:
    """Persist a new product review."""
    review = Review(
        user_id=user_id,
        product_id=product_id,
        rating=rating,
        comment=comment,
    )
    db.add(review)
    db.commit()
    db.refresh(review)
    return review


def save_review(db: Session, review: Review) -> Review:
    """Commit updates to an existing review."""
    db.commit()
    db.refresh(review)
    return review


def delete_review(db: Session, review: Review, *, commit: bool = True) -> None:
    """Delete a review."""
    db.delete(review)
    if commit:
        db.commit()
