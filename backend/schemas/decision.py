"""Pydantic v2 request and response schemas for SmartReco Decision Twin API."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

EvidenceStatus = Literal["verified_fact", "inferred_match", "insufficient_data"]
RiskSeverity = Literal["low", "moderate", "high", "insufficient_data"]
DecisionOutcome = Literal[
    "Good Match",
    "Consider Alternatives",
    "Review More Information",
    "Not Recommended for Your Requirements",
]


class RequirementInput(BaseModel):
    """Customer requirements submitted for server-authoritative evaluation."""

    product_id: int = Field(..., ge=1, description="Target product ID from catalogue")
    replacement_product_id: int | None = Field(
        default=None,
        ge=1,
        description="Optional existing product ID being replaced",
    )
    usage_text: str | None = Field(
        default=None,
        max_length=1000,
        description="Intended product usage description",
    )
    max_budget: Decimal | None = Field(
        default=None,
        ge=0,
        le=Decimal("10000000"),
        description="Maximum budget in INR",
    )
    preferred_brand: str | None = Field(default=None, max_length=100)
    required_features: list[str] = Field(default_factory=list, max_length=15)
    priorities: list[str] = Field(default_factory=list, max_length=5)

    @field_validator("usage_text", "preferred_brand")
    @classmethod
    def _strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("required_features", "priorities")
    @classmethod
    def _clean_string_list(cls, items: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for raw in items:
            item = raw.strip()
            if not item:
                continue
            if len(item) > 80:
                raise ValueError("Each item must be 80 characters or fewer.")
            key = item.lower()
            if key not in seen:
                seen.add(key)
                cleaned.append(item)
        return cleaned


class SimulationOverrides(BaseModel):
    """What-if adjustments applied on top of base requirements without saving."""

    product_id: int | None = Field(default=None, ge=1)
    max_budget: Decimal | None = Field(default=None, ge=0, le=Decimal("10000000"))
    budget_delta: Decimal | None = Field(
        default=None,
        ge=Decimal("-10000000"),
        le=Decimal("10000000"),
    )
    preferred_brand: str | None = Field(default=None, max_length=100)
    top_priority: str | None = Field(default=None, max_length=60)
    required_features: list[str] | None = Field(default=None, max_length=15)


class SimulationRequest(BaseModel):
    """Request payload for non-persisting what-if shopping simulation."""

    requirements: RequirementInput
    overrides: SimulationOverrides = Field(default_factory=SimulationOverrides)


class ScoreDimensionResponse(BaseModel):
    key: str
    label: str
    score: float = Field(..., ge=0, le=100)
    max_points: float = Field(..., ge=0, le=100)
    weight_pct: float = Field(..., ge=0, le=100)
    status: str
    evidence_status: EvidenceStatus
    explanation: str


class BudgetAnalysisResponse(BaseModel):
    product_price: float
    mrp: float | None = None
    discount_percentage: int = 0
    max_budget: float | None = None
    difference: float | None = None
    over_budget_pct: float | None = None
    within_budget: bool | None = None
    evidence_status: EvidenceStatus


class FeatureMatchResponse(BaseModel):
    feature: str
    matched: bool
    matched_term: str | None = None
    evidence_status: EvidenceStatus
    note: str


class RiskItemResponse(BaseModel):
    code: str
    severity: RiskSeverity
    title: str
    detail: str
    evidence_status: EvidenceStatus


class ProductFactSummary(BaseModel):
    product_id: int
    name: str
    brand: str | None = None
    category: str
    price: float
    discount_percentage: int = 0
    stock: int
    is_active: bool
    description: str
    average_rating: float | None = None
    review_count: int = 0
    interaction_count: int = 0
    evidence_status: EvidenceStatus = "verified_fact"


class ReplacementComparisonResponse(BaseModel):
    product_id: int
    name: str
    brand: str | None = None
    category: str
    price: float
    price_difference: float
    same_category: bool
    evidence_status: EvidenceStatus = "verified_fact"


class AlternativeProductResponse(BaseModel):
    product_id: int
    name: str
    brand: str | None = None
    category: str
    price: float
    discount_percentage: int = 0
    stock: int
    is_active: bool
    average_rating: float | None = None
    review_count: int = 0
    image_url: str | None = None
    suitability_score: float = Field(..., ge=0, le=100)
    score_delta: float
    price_delta: float
    rating_delta: float | None = None
    rating_evidence_status: EvidenceStatus
    matched_features: list[str]
    missing_features: list[str]
    extra_features: list[str]
    stock_status: str
    reason: str
    evidence_status: EvidenceStatus


class DecisionReportResponse(BaseModel):
    """Complete 9-section Purchase Decision Report returned by the backend."""

    model_config = ConfigDict(from_attributes=True)

    report_id: int | None = None
    persisted: bool = False
    created_at: datetime | None = None
    requirements: RequirementInput
    selected_product: ProductFactSummary
    replacement_product: ReplacementComparisonResponse | None = None
    suitability_score: float = Field(..., ge=0, le=100)
    weights: dict[str, float]
    dimensions: list[ScoreDimensionResponse]
    budget_analysis: BudgetAnalysisResponse
    feature_matches: list[FeatureMatchResponse]
    overall_risk_level: RiskSeverity
    risks: list[RiskItemResponse]
    alternatives: list[AlternativeProductResponse]
    outcome: DecisionOutcome
    outcome_rationale: str
    evidence_limitations: list[str]
    methodology_note: str


class SimulationResponse(BaseModel):
    """Comparison between baseline evaluation and simulated what-if scenario."""

    baseline_score: float
    simulated_score: float
    score_delta: float
    baseline_outcome: DecisionOutcome
    simulated_outcome: DecisionOutcome
    persisted: bool = False
    simulated_report: DecisionReportResponse


class DecisionHistorySummary(BaseModel):
    report_id: int
    product_id: int | None
    product_name: str
    suitability_score: float
    risk_level: RiskSeverity
    outcome: DecisionOutcome
    created_at: datetime


class DecisionHistoryListResponse(BaseModel):
    items: list[DecisionHistorySummary]
    total: int
    page: int
    page_size: int
    total_pages: int


class DecisionDeleteResponse(BaseModel):
    deleted: bool
    deleted_count: int = 0
    message: str
