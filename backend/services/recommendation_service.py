"""Recommendation service bridging ML engines, product enrichment, and usage logging."""

from sqlalchemy.orm import Session

from backend.ml.evaluator import evaluate_current_database
from backend.ml.hybrid_recommender import (
    recommend_hybrid,
    recommend_similar_products,
)
from backend.ml.matrix_builder import (
    DEFAULT_INTERACTION_WEIGHTS as INTERACTION_WEIGHTS,
    build_user_item_matrix,
)
from backend.models.recommendation_log import RecommendationLog
from backend.schemas.product import ProductResponse
from backend.services.product_service import _enrich_products


def get_user_item_matrix(db: Session):
    """Return the active-customer user-item preference matrix."""
    return build_user_item_matrix(db)


def get_recommendations(
    user_id: int,
    db: Session,
    limit: int = 10,
    strategy: str = "hybrid",
    similarity: str = "cosine",
    log_usage: bool = True,
) -> list[dict]:
    """Generate personalized or cold-start fallback recommendations and log serving."""
    raw_items, overall_strategy = recommend_hybrid(
        db,
        user_id=user_id,
        limit=limit,
        similarity_method=similarity,
        strategy=strategy,
    )

    if log_usage:
        db.add(
            RecommendationLog(
                user_id=user_id,
                strategy=overall_strategy,
                context_product_id=None,
                recommended_count=len(raw_items),
            )
        )
        db.commit()

    return _format_items(db, raw_items)


def get_similar_product_recommendations(
    product_id: int,
    db: Session,
    *,
    user_id: int | None = None,
    limit: int = 6,
    log_usage: bool = True,
) -> list[dict]:
    """Generate item-based CF similar products for a product detail page."""
    raw_items, overall_strategy = recommend_similar_products(
        db, product_id=product_id, limit=limit
    )

    if log_usage:
        db.add(
            RecommendationLog(
                user_id=user_id,
                strategy=f"similar:{overall_strategy}",
                context_product_id=product_id,
                recommended_count=len(raw_items),
            )
        )
        db.commit()

    return _format_items(db, raw_items)


def run_offline_evaluation(db: Session, *, k: int = 5) -> dict:
    """Evaluate collaborative filtering and baseline models on live DB interactions."""
    return evaluate_current_database(db, k=k)


def _format_items(db: Session, raw_items: list[dict]) -> list[dict]:
    if not raw_items:
        return []
    enriched = _enrich_products(db, [entry["product"] for entry in raw_items])
    product_map = {p.id: p for p in enriched}

    formatted: list[dict] = []
    for entry in raw_items:
        prod_id = entry["product"].id
        prod_resp: ProductResponse = product_map[prod_id]
        formatted.append(
            {
                "product": prod_resp,
                "recommendation_score": entry["recommendation_score"],
                "strategy": entry["strategy"],
                "is_fallback": entry["is_fallback"],
                "reason": entry["reason"],
                "breakdown": entry["breakdown"],
            }
        )
    return formatted


__all__ = [
    "INTERACTION_WEIGHTS",
    "get_user_item_matrix",
    "get_recommendations",
    "get_similar_product_recommendations",
    "run_offline_evaluation",
]
