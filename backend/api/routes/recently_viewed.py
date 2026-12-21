"""Customer recently viewed browsing history REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.recently_viewed import (
    ClearHistoryResponse,
    RecentlyViewedCreateRequest,
    RecentlyViewedItemResponse,
    RecentlyViewedListResponse,
)
from backend.services.recently_viewed_service import (
    clear_recently_viewed_history,
    get_recently_viewed,
    record_product_view,
    remove_recently_viewed_item,
)
from backend.utils.rate_limiter import rate_limit_dependency, write_rate_limiter

router = APIRouter(prefix="/recently-viewed", tags=["Recently Viewed"])


@router.get("/", response_model=RecentlyViewedListResponse)
def list_recently_viewed(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List the authenticated customer's active recently viewed products."""
    return get_recently_viewed(
        db,
        user_id=current_user.id,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/",
    response_model=RecentlyViewedItemResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit_dependency(write_rate_limiter, "recently_viewed"))
    ],
)
def add_recently_viewed(
    data: RecentlyViewedCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Record or refresh a product view in the authenticated user's browsing history."""
    try:
        return record_product_view(
            db,
            current_user=current_user,
            product_id=data.product_id,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_recently_viewed_item(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Remove a single product from the authenticated user's browsing history."""
    try:
        remove_recently_viewed_item(
            db,
            user_id=current_user.id,
            product_id=product_id,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/", response_model=ClearHistoryResponse)
def clear_my_recently_viewed(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Clear all browsing history entries for the authenticated user."""
    return clear_recently_viewed_history(db, user_id=current_user.id)
