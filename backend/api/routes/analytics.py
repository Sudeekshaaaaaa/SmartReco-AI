"""Admin analytics REST API routes."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.core.dependencies import require_admin
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.analytics import AnalyticsOverviewResponse
from backend.services.analytics_service import get_analytics_overview

router = APIRouter(
    prefix="/analytics",
    tags=["Analytics"],
)


@router.get("/overview", response_model=AnalyticsOverviewResponse)
def analytics_overview(
    granularity: str = Query(
        default="daily", pattern="^(daily|weekly|monthly)$"
    ),
    db: Session = Depends(get_db),
    _current_admin: User = Depends(require_admin),
):
    """Return live system, interaction, product, order, and recommendation analytics."""
    return get_analytics_overview(db, trend_granularity=granularity)
