"""REST API routes for SmartReco Decision Twin."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.decision import (
    DecisionDeleteResponse,
    DecisionHistoryListResponse,
    DecisionReportResponse,
    RequirementInput,
    SimulationRequest,
    SimulationResponse,
)
from backend.services.decision_service import (
    clear_history,
    delete_history_report,
    evaluate_and_save,
    get_history_report,
    list_history,
    simulate_what_if,
)

router = APIRouter(
    prefix="/decisions",
    tags=["Decision Twin"],
)


@router.post(
    "/evaluate",
    response_model=DecisionReportResponse,
    status_code=status.HTTP_201_CREATED,
)
def evaluate_decision(
    payload: RequirementInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Evaluate a product against stated requirements and save the report."""
    try:
        return evaluate_and_save(db, user_id=current_user.id, requirements=payload)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


@router.post("/simulate", response_model=SimulationResponse)
def simulate_decision(
    payload: SimulationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run a non-persisting what-if evaluation with modified requirements."""
    try:
        return simulate_what_if(db, user_id=current_user.id, request=payload)
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


@router.get("/history", response_model=DecisionHistoryListResponse)
def get_decision_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List saved decision evaluations belonging to the authenticated user."""
    return list_history(
        db, user_id=current_user.id, page=page, page_size=page_size
    )


@router.get("/history/{report_id}", response_model=DecisionReportResponse)
def get_decision_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve a single saved decision report owned by the authenticated user."""
    report = get_history_report(db, user_id=current_user.id, report_id=report_id)
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Decision report not found.",
        )
    return report


@router.delete("/history/{report_id}", response_model=DecisionDeleteResponse)
def delete_decision_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a single saved decision report owned by the authenticated user."""
    deleted = delete_history_report(
        db, user_id=current_user.id, report_id=report_id
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Decision report not found.",
        )
    return DecisionDeleteResponse(
        deleted=True,
        deleted_count=1,
        message="Decision report deleted.",
    )


@router.delete("/history", response_model=DecisionDeleteResponse)
def clear_decision_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete all saved decision reports owned by the authenticated user."""
    count = clear_history(db, user_id=current_user.id)
    return DecisionDeleteResponse(
        deleted=True,
        deleted_count=count,
        message=f"Deleted {count} decision report(s).",
    )
