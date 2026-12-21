"""Recommendation REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.core.dependencies import get_current_user, require_admin
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.recommendation import (
    EvaluationResponse,
    RecommendationItemResponse,
)
from backend.services.recommendation_service import (
    get_recommendations,
    get_similar_product_recommendations,
    run_offline_evaluation,
)

router = APIRouter(
    prefix="/recommendations",
    tags=["Recommendations"],
)


@router.get("/", response_model=list[RecommendationItemResponse])
def recommend_products(
    limit: int = Query(default=10, ge=1, le=50),
    strategy: str = Query(
        default="hybrid", pattern="^(hybrid|user_cf|item_cf)$"
    ),
    similarity: str = Query(default="cosine", pattern="^(cosine|pearson)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get personalized hybrid/CF product recommendations with cold-start fallback."""
    return get_recommendations(
        user_id=current_user.id,
        db=db,
        limit=limit,
        strategy=strategy,
        similarity=similarity,
    )


@router.get(
    "/similar/{product_id}",
    response_model=list[RecommendationItemResponse],
)
def similar_products(
    product_id: int,
    limit: int = Query(default=6, ge=1, le=20),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get item-based CF similar products for a given product."""
    try:
        return get_similar_product_recommendations(
            product_id=product_id,
            db=db,
            user_id=current_user.id,
            limit=limit,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(error)
        ) from error


@router.get("/evaluate", response_model=EvaluationResponse)
def evaluate_recommendations(
    k: int = Query(default=5, ge=1, le=20),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Run leak-free offline ML evaluation (Precision@K, Recall@K, F1, MAP, NDCG, Coverage, Diversity)."""
    return run_offline_evaluation(db, k=k)
