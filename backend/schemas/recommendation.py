"""Recommendation API response schemas."""

from pydantic import BaseModel

from backend.schemas.product import ProductResponse


class ScoreBreakdown(BaseModel):
    """Per-component normalized score breakdown."""

    user_cf: float
    item_cf: float
    popularity: float


class RecommendationItemResponse(BaseModel):
    """Single recommended product with score, strategy, fallback flag, and explanation."""

    product: ProductResponse
    recommendation_score: float
    strategy: str
    is_fallback: bool
    reason: str
    breakdown: ScoreBreakdown


class EvaluationResponse(BaseModel):
    """Offline ML evaluation metrics report."""

    status: str
    evaluation_scope: str = "live_database"
    k: int
    split_strategy: str | None = None
    split_cutoff_timestamp: str | None = None
    evaluated_users: int | None = None
    message: str | None = None
    dataset: dict[str, int]
    strategies: dict[str, dict[str, float]]
