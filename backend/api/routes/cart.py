"""Shopping cart REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.cart import (
    CartAddRequest,
    CartSummaryResponse,
    CartUpdateRequest,
)
from backend.services.cart_service import (
    add_to_cart,
    clear_cart as clear_user_cart_service,
    get_cart_summary,
    remove_from_cart,
    update_cart_quantity,
)

router = APIRouter(prefix="/cart", tags=["Cart"])


@router.get("/", response_model=CartSummaryResponse)
def view_cart(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the authenticated user's cart with subtotal and total."""
    return get_cart_summary(db, current_user=current_user)


@router.post(
    "/",
    response_model=CartSummaryResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_item_to_cart(
    data: CartAddRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add a product to the cart after stock validation."""
    try:
        return add_to_cart(
            db,
            current_user=current_user,
            product_id=data.product_id,
            quantity=data.quantity,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error


@router.put("/{product_id}", response_model=CartSummaryResponse)
def update_item_quantity(
    product_id: int,
    data: CartUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update the quantity of a product in the cart."""
    try:
        return update_cart_quantity(
            db,
            current_user=current_user,
            product_id=product_id,
            quantity=data.quantity,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error


@router.delete("/{product_id}", response_model=CartSummaryResponse)
def delete_cart_item(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Remove a single product from the cart."""
    try:
        return remove_from_cart(
            db, current_user=current_user, product_id=product_id
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error


@router.delete("/", response_model=CartSummaryResponse)
def clear_cart(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Clear all items from the user's cart."""
    return clear_user_cart_service(db, current_user=current_user)
