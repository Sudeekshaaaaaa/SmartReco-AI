"""Product ratings and reviews REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.review import (
    ProductReviewsSummaryResponse,
    ReviewCreateRequest,
    ReviewResponse,
    ReviewUpdateRequest,
)
from backend.services.review_service import (
    create_review,
    delete_review,
    get_product_reviews,
    update_review,
)
from backend.utils.rate_limiter import rate_limit_dependency, write_rate_limiter

router = APIRouter(prefix="/reviews", tags=["Reviews"])


@router.get("/product/{product_id}", response_model=ProductReviewsSummaryResponse)
def list_reviews_for_product(
    product_id: int,
    db: Session = Depends(get_db),
):
    """Get rating summary and reviews for an active product."""
    try:
        return get_product_reviews(db, product_id=product_id)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error


@router.post(
    "/",
    response_model=ReviewResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit_dependency(write_rate_limiter, "reviews"))
    ],
)
def submit_review(
    data: ReviewCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Submit a 1-5 star rating and optional review for an active product."""
    try:
        return create_review(db, current_user=current_user, data=data)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except FileExistsError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(error)
        ) from error


@router.put("/{review_id}", response_model=ReviewResponse)
def edit_review(
    review_id: int,
    data: ReviewUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update a review authored by the authenticated user."""
    try:
        return update_review(
            db, review_id=review_id, current_user=current_user, data=data
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except PermissionError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(error)
        ) from error


@router.delete("/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_review(
    review_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a review (owner or administrator only)."""
    try:
        delete_review(db, review_id=review_id, current_user=current_user)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except PermissionError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(error)
        ) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
