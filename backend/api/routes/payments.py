"""Payment gateway configuration, online payment initiation/verification, and webhook routes."""

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.order import OrderResponse
from backend.schemas.payment import (
    OnlinePaymentFailureRequest,
    OnlinePaymentInitiateRequest,
    OnlinePaymentInitiateResponse,
    OnlinePaymentVerifyRequest,
    PaymentConfigResponse,
)
from backend.services.order_service import create_order
from backend.services.payment_service import (
    PaymentNotConfiguredError,
    PaymentVerificationError,
    attach_gateway_order,
    get_payment_config,
    handle_razorpay_webhook,
    record_online_payment_failure,
    retry_online_payment_order,
    verify_online_payment_callback,
)

router = APIRouter(prefix="/payments", tags=["Payments"])


@router.get("/config", response_model=PaymentConfigResponse)
def payment_config():
    """Return safe payment configuration capabilities for checkout."""
    return get_payment_config()


@router.post(
    "/online/initiate",
    response_model=OnlinePaymentInitiateResponse,
    status_code=status.HTTP_201_CREATED,
)
def initiate_online_payment(
    data: OnlinePaymentInitiateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a pending order and initialize a sandbox/live Razorpay gateway order."""
    try:
        order = create_order(db, current_user=current_user, data=data)
        return attach_gateway_order(db, order=order)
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


@router.post(
    "/online/retry/{order_id}",
    response_model=OnlinePaymentInitiateResponse,
)
def retry_online_payment(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve or create a Razorpay order for retrying an unpaid online order."""
    try:
        return retry_online_payment_order(
            db, order_id=order_id, user_id=current_user.id
        )
    except PaymentNotConfiguredError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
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


@router.post("/online/fail", response_model=OrderResponse)
def report_online_payment_failure(
    data: OnlinePaymentFailureRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Record payment gateway failure or customer cancellation safely."""
    try:
        return record_online_payment_failure(
            db,
            user_id=current_user.id,
            order_id=data.order_id,
            gateway_payment_id=data.gateway_payment_id,
            error_code=data.error_code,
            error_description=data.error_description,
            reason=data.reason,
            cancelled_by_user=data.cancelled_by_user,
            cancel_order=data.cancel_order,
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


@router.post("/online/verify", response_model=OrderResponse)
def verify_online_payment(
    data: OnlinePaymentVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify Razorpay HMAC signature on backend and mark payment completed."""
    try:
        return verify_online_payment_callback(
            db,
            user_id=current_user.id,
            order_id=data.order_id,
            gateway_order_id=data.gateway_order_id,
            gateway_payment_id=data.gateway_payment_id,
            gateway_signature=data.gateway_signature,
        )
    except PaymentNotConfiguredError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error
    except PermissionError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(error)
        ) from error
    except PaymentVerificationError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error


@router.post(
    "/online/retry/{order_id}",
    response_model=OnlinePaymentInitiateResponse,
)
def retry_online_payment(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve or create a Razorpay order for retrying an unpaid online order."""
    try:
        return retry_online_payment_order(
            db, order_id=order_id, user_id=current_user.id
        )
    except PaymentNotConfiguredError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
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


@router.post("/online/fail", response_model=OrderResponse)
def report_online_payment_failure(
    data: OnlinePaymentFailureRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Record payment gateway failure or customer cancellation safely."""
    try:
        return record_online_payment_failure(
            db,
            user_id=current_user.id,
            order_id=data.order_id,
            gateway_payment_id=data.gateway_payment_id,
            error_code=data.error_code,
            error_description=data.error_description,
            reason=data.reason,
            cancelled_by_user=data.cancelled_by_user,
            cancel_order=data.cancel_order,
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


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """Verify Razorpay webhook signature and reconcile payment idempotently."""
    raw_body = await request.body()
    try:
        return handle_razorpay_webhook(
            db, raw_body=raw_body, webhook_signature=x_razorpay_signature
        )
    except PaymentNotConfiguredError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
    except PaymentVerificationError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)
        ) from error
