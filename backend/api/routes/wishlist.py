"""Wishlist REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.wishlist import WishlistAddRequest, WishlistItemResponse
from backend.services.wishlist_service import (
    DuplicateWishlistError,
    add_to_wishlist,
    get_wishlist,
    remove_from_wishlist,
)

router = APIRouter(prefix="/wishlist", tags=["Wishlist"])


@router.get("/", response_model=list[WishlistItemResponse])
def list_wishlist(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return all active products in the authenticated user's wishlist."""
    return get_wishlist(db, current_user=current_user)


@router.post(
    "/",
    response_model=WishlistItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_wishlist_item(
    data: WishlistAddRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add a product to the authenticated user's wishlist."""
    try:
        return add_to_wishlist(
            db, current_user=current_user, product_id=data.product_id
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except DuplicateWishlistError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(error)
        ) from error


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_wishlist_item(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Remove a product from the authenticated user's wishlist."""
    try:
        remove_from_wishlist(
            db, current_user=current_user, product_id=product_id
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
