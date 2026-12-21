"""Customer interaction tracking REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.interaction import (
    InteractionCreate,
    InteractionResponse,
    InteractionSummaryResponse,
)
from backend.services.interaction_service import (
    get_user_history,
    get_user_summary,
    record_customer_interaction,
)
from backend.utils.rate_limiter import rate_limit_dependency, write_rate_limiter

router = APIRouter(prefix="/interactions", tags=["Interactions"])


@router.post(
    "/",
    response_model=InteractionResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit_dependency(write_rate_limiter, "interactions"))
    ],
)
def create_interaction(
    data: InteractionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Record a product interaction for the authenticated user."""
    try:
        return record_customer_interaction(
            db, current_user=current_user, data=data
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error


@router.get("/", response_model=list[InteractionResponse])
def get_my_interactions(
    interaction_type: str | None = Query(
        default=None,
        pattern="^(view|click|wishlist|cart|purchase|rating|review)$",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the authenticated user's interaction history."""
    return get_user_history(
        db,
        user_id=current_user.id,
        interaction_type=interaction_type,
        page=page,
        page_size=page_size,
    )


@router.get("/summary", response_model=InteractionSummaryResponse)
def get_my_interaction_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return interaction counts grouped by type for the authenticated user."""
    return get_user_summary(db, user_id=current_user.id)
