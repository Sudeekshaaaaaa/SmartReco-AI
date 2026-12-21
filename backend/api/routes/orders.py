"""Order and purchase management REST API routes."""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user, require_admin
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.order import (
    AdminOrderStatsResponse,
    OrderCreateRequest,
    OrderPaymentUpdateRequest,
    OrderResponse,
    OrderStatusUpdateRequest,
    ReorderResponse,
)
from backend.services.order_service import (
    create_order,
    get_admin_order_stats,
    get_all_orders_admin,
    get_customer_orders,
    get_order_for_user,
    reorder_order_items,
    update_order_payment_status,
    update_order_status,
)
from backend.services.payment_service import PaymentNotConfiguredError

router = APIRouter(prefix="/orders", tags=["Orders"])


@router.post(
    "/",
    response_model=OrderResponse,
    status_code=status.HTTP_201_CREATED,
)
def place_order(
    data: OrderCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a transactional order from cart or explicit line items."""
    try:
        return create_order(db, current_user=current_user, data=data)
    except PaymentNotConfiguredError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error


@router.get("/", response_model=list[OrderResponse])
def my_orders(
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List order history for the authenticated user."""
    return get_customer_orders(
        db, current_user=current_user, status=status_filter
    )


@router.get("/admin/stats", response_model=AdminOrderStatsResponse)
def admin_order_stats(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Return aggregated order counts and paid vs pending COD revenue (admin only)."""
    return get_admin_order_stats(db)


@router.get("/admin/all", response_model=list[OrderResponse])
def admin_all_orders(
    search: str | None = Query(default=None, max_length=120),
    status_filter: str | None = Query(default=None, alias="status"),
    payment_status: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """List all orders across all customers with search and filters (admin only)."""
    return get_all_orders_admin(
        db,
        search=search,
        status=status_filter,
        payment_status=payment_status,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/{order_id}", response_model=OrderResponse)
def order_detail(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch a single order owned by the user (or any order for admin)."""
    try:
        return get_order_for_user(
            db, order_id=order_id, current_user=current_user
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except PermissionError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(error)
        ) from error


@router.patch("/{order_id}/status", response_model=OrderResponse)
def patch_order_status(
    order_id: int,
    data: OrderStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update order status (admin) or cancel own pending/confirmed order (customer)."""
    try:
        return update_order_status(
            db,
            order_id=order_id,
            new_status=data.status,
            current_user=current_user,
            note=data.note,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except PermissionError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(error)
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error


@router.patch("/{order_id}/payment", response_model=OrderResponse)
def patch_order_payment_status(
    order_id: int,
    data: OrderPaymentUpdateRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    """Record COD payment collection or reconcile payment status (admin only)."""
    try:
        return update_order_payment_status(
            db,
            order_id=order_id,
            payment_status=data.payment_status,
            admin_user=current_admin,
            note=data.note,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error


@router.post("/{order_id}/reorder", response_model=ReorderResponse)
def reorder_items(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add available items from a past order back into the customer's cart."""
    try:
        return reorder_order_items(
            db, order_id=order_id, current_user=current_user
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except PermissionError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(error)
        ) from error
