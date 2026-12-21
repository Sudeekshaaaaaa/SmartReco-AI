"""Service layer orchestrating SmartReco Decision Twin evaluations and history.

All product facts are fetched authoritatively from SQLite. Recommendations are
read-only (no RecommendationLog rows are ever created). Simulation calls never
persist reports to the database.
"""

from datetime import datetime, timezone
from decimal import Decimal
import json
from typing import Any

from sqlalchemy.orm import Session

from backend.ml.hybrid_recommender import recommend_hybrid
from backend.models.decision_report import DecisionReport
from backend.repositories import decision_repo, product_repo
from backend.schemas.decision import (
    DecisionHistoryListResponse,
    DecisionHistorySummary,
    DecisionReportResponse,
    RequirementInput,
    SimulationRequest,
    SimulationResponse,
)
from backend.services.decision_alternatives import discover_alternatives
from backend.services.decision_risk import classify_outcome, detect_purchase_risks
from backend.services.decision_scoring import (
    EVIDENCE_VERIFIED,
    score_product_suitability,
)
from backend.services.pricing_service import quantize_money


def _read_only_affinity_score(db: Session, *, user_id: int, product_id: int) -> float | None:
    """Best-effort read-only personal affinity lookup without logging usage."""
    try:
        raw_items, _strategy = recommend_hybrid(db, user_id=user_id, limit=20)
    except Exception:
        return None
    for entry in raw_items:
        prod = entry.get("product")
        if prod is not None and prod.id == product_id:
            score = entry.get("recommendation_score")
            if score is None:
                return None
            # Normalize positive scores conservatively into [0, 1].
            return max(0.0, min(1.0, float(score)))
    return None


def _build_report_payload(
    db: Session,
    *,
    user_id: int,
    requirements: RequirementInput,
) -> dict[str, Any]:
    """Compute an authoritative, non-persisted Decision Twin report payload."""
    # include_inactive=True allows evaluating & explicitly flagging inactive items.
    product = product_repo.get_product_by_id(
        db, requirements.product_id, include_inactive=True
    )
    if product is None:
        raise LookupError(f"Product {requirements.product_id} not found.")

    replacement_info: dict[str, Any] | None = None
    if requirements.replacement_product_id is not None:
        rep_prod = product_repo.get_product_by_id(
            db, requirements.replacement_product_id, include_inactive=True
        )
        if rep_prod is None:
            raise LookupError(
                f"Replacement product {requirements.replacement_product_id} not found."
            )
        target_price = float(quantize_money(product.price))
        rep_price = float(quantize_money(rep_prod.price))
        replacement_info = {
            "product_id": rep_prod.id,
            "name": rep_prod.name,
            "brand": rep_prod.brand,
            "category": rep_prod.category,
            "price": rep_price,
            "price_difference": round(target_price - rep_price, 2),
            "same_category": rep_prod.category == product.category,
            "evidence_status": EVIDENCE_VERIFIED,
        }

    stats_map = product_repo.get_product_stats_map(db, [product.id])
    affinity = _read_only_affinity_score(db, user_id=user_id, product_id=product.id)

    scoring_result = score_product_suitability(
        product=product,
        stats=stats_map.get(product.id),
        max_budget=requirements.max_budget,
        usage_text=requirements.usage_text,
        preferred_brand=requirements.preferred_brand,
        required_features=requirements.required_features,
        priorities=requirements.priorities,
        personal_affinity_score=affinity,
    )

    alternatives = discover_alternatives(
        db,
        target_product=product,
        target_scoring=scoring_result,
        max_budget=requirements.max_budget,
        usage_text=requirements.usage_text,
        preferred_brand=requirements.preferred_brand,
        required_features=requirements.required_features,
        priorities=requirements.priorities,
        limit=3,
    )

    risk_result = detect_purchase_risks(
        scoring_result=scoring_result,
        alternatives=alternatives,
    )

    outcome, outcome_rationale = classify_outcome(
        scoring_result=scoring_result,
        risk_result=risk_result,
        alternatives=alternatives,
    )

    return {
        "report_id": None,
        "persisted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "requirements": requirements.model_dump(mode="json"),
        "selected_product": scoring_result["facts"],
        "replacement_product": replacement_info,
        "suitability_score": scoring_result["suitability_score"],
        "weights": scoring_result["weights"],
        "dimensions": scoring_result["dimensions"],
        "budget_analysis": scoring_result["budget_analysis"],
        "feature_matches": scoring_result["feature_matches"],
        "overall_risk_level": risk_result["overall_risk_level"],
        "risks": risk_result["risks"],
        "alternatives": alternatives,
        "outcome": outcome,
        "outcome_rationale": outcome_rationale,
        "evidence_limitations": risk_result["evidence_limitations"],
        "methodology_note": scoring_result["methodology_note"],
    }


def evaluate_and_save(
    db: Session,
    *,
    user_id: int,
    requirements: RequirementInput,
) -> DecisionReportResponse:
    """Evaluate a product against requirements and persist the report snapshot."""
    payload = _build_report_payload(db, user_id=user_id, requirements=requirements)

    record = decision_repo.create_report(
        db,
        user_id=user_id,
        product_id=requirements.product_id,
        replacement_product_id=requirements.replacement_product_id,
        requirements_json=json.dumps(requirements.model_dump(mode="json")),
        report_json=json.dumps(payload),
        suitability_score=payload["suitability_score"],
        risk_level=payload["overall_risk_level"],
        outcome=payload["outcome"],
    )

    payload["report_id"] = record.id
    payload["persisted"] = True
    payload["created_at"] = record.created_at
    return DecisionReportResponse.model_validate(payload)


def simulate_what_if(
    db: Session,
    *,
    user_id: int,
    request: SimulationRequest,
) -> SimulationResponse:
    """Run a non-persisting what-if evaluation comparing baseline vs. overrides."""
    base_req = request.requirements
    baseline_payload = _build_report_payload(db, user_id=user_id, requirements=base_req)

    ov = request.overrides
    new_budget: Decimal | None = base_req.max_budget
    if ov.max_budget is not None:
        new_budget = ov.max_budget
    elif ov.budget_delta is not None and base_req.max_budget is not None:
        new_budget = max(Decimal("0.00"), base_req.max_budget + ov.budget_delta)

    new_priorities = list(base_req.priorities)
    if ov.top_priority and ov.top_priority.strip():
        tp = ov.top_priority.strip()
        new_priorities = [tp] + [p for p in new_priorities if p.lower() != tp.lower()]
        new_priorities = new_priorities[:5]

    sim_req = RequirementInput(
        product_id=ov.product_id if ov.product_id is not None else base_req.product_id,
        replacement_product_id=base_req.replacement_product_id,
        usage_text=base_req.usage_text,
        max_budget=new_budget,
        preferred_brand=(
            ov.preferred_brand
            if ov.preferred_brand is not None
            else base_req.preferred_brand
        ),
        required_features=(
            ov.required_features
            if ov.required_features is not None
            else base_req.required_features
        ),
        priorities=new_priorities,
    )

    sim_payload = _build_report_payload(db, user_id=user_id, requirements=sim_req)
    sim_payload["persisted"] = False

    base_score = float(baseline_payload["suitability_score"])
    sim_score = float(sim_payload["suitability_score"])

    return SimulationResponse(
        baseline_score=base_score,
        simulated_score=sim_score,
        score_delta=round(sim_score - base_score, 2),
        baseline_outcome=baseline_payload["outcome"],
        simulated_outcome=sim_payload["outcome"],
        persisted=False,
        simulated_report=DecisionReportResponse.model_validate(sim_payload),
    )


def _record_to_summary(record: DecisionReport) -> DecisionHistorySummary:
    product_name = "Unknown Product"
    try:
        parsed = json.loads(record.report_json)
        selected = parsed.get("selected_product") or {}
        if selected.get("name"):
            product_name = str(selected["name"])
    except (ValueError, TypeError):
        pass

    return DecisionHistorySummary(
        report_id=record.id,
        product_id=record.product_id,
        product_name=product_name,
        suitability_score=record.suitability_score,
        risk_level=record.risk_level,  # type: ignore[arg-type]
        outcome=record.outcome,  # type: ignore[arg-type]
        created_at=record.created_at,
    )


def list_history(
    db: Session,
    *,
    user_id: int,
    page: int = 1,
    page_size: int = 20,
) -> DecisionHistoryListResponse:
    """Return paginated decision report summaries for user_id only."""
    items, total, total_pages = decision_repo.list_reports_by_user(
        db, user_id=user_id, page=page, page_size=page_size
    )
    return DecisionHistoryListResponse(
        items=[_record_to_summary(r) for r in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_history_report(
    db: Session,
    *,
    user_id: int,
    report_id: int,
) -> DecisionReportResponse | None:
    """Fetch a single saved report owned strictly by user_id."""
    record = decision_repo.get_report_for_user(
        db, report_id=report_id, user_id=user_id
    )
    if record is None:
        return None
    payload = json.loads(record.report_json)
    payload["report_id"] = record.id
    payload["persisted"] = True
    payload["created_at"] = record.created_at
    return DecisionReportResponse.model_validate(payload)


def delete_history_report(
    db: Session,
    *,
    user_id: int,
    report_id: int,
) -> bool:
    """Delete a single report owned by user_id."""
    return decision_repo.delete_report_for_user(
        db, report_id=report_id, user_id=user_id
    )


def clear_history(
    db: Session,
    *,
    user_id: int,
) -> int:
    """Clear all reports owned by user_id."""
    return decision_repo.delete_all_reports_for_user(db, user_id=user_id)
