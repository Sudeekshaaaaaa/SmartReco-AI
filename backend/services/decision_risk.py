"""Rule-based purchase regret risk detector for SmartReco Decision Twin.

All warnings are derived strictly from verifiable database fields, scoring
evidence, and discovered alternatives. Never fabricates customer complaints,
defects, or unverified review patterns.
"""

from typing import Any

SEVERITY_LOW = "low"
SEVERITY_MODERATE = "moderate"
SEVERITY_HIGH = "high"
SEVERITY_INSUFFICIENT = "insufficient_data"

EVIDENCE_VERIFIED = "verified_fact"
EVIDENCE_INFERRED = "inferred_match"
EVIDENCE_INSUFFICIENT = "insufficient_data"

OUTCOME_GOOD = "Good Match"
OUTCOME_CONSIDER_ALTS = "Consider Alternatives"
OUTCOME_REVIEW_MORE = "Review More Information"
OUTCOME_NOT_RECOMMENDED = "Not Recommended for Your Requirements"

SPARSE_DESCRIPTION_THRESHOLD = 40


def detect_purchase_risks(
    *,
    scoring_result: dict[str, Any],
    alternatives: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Identify purchase regret risks, overall risk level, and evidence limitations."""
    facts = scoring_result["facts"]
    budget = scoring_result["budget_analysis"]
    feature_matches = scoring_result["feature_matches"]
    alts = alternatives or []

    risks: list[dict[str, Any]] = []
    evidence_limitations: list[str] = []

    # 1. Availability: inactive or out of stock.
    if not facts["is_active"]:
        risks.append(
            {
                "code": "product_inactive",
                "severity": SEVERITY_HIGH,
                "title": "Product is currently inactive",
                "detail": "This product is marked inactive in the catalogue and cannot be purchased right now.",
                "evidence_status": EVIDENCE_VERIFIED,
            }
        )

    if facts["stock"] <= 0:
        risks.append(
            {
                "code": "out_of_stock",
                "severity": SEVERITY_HIGH,
                "title": "Product is out of stock",
                "detail": "Current catalogue stock is 0 units.",
                "evidence_status": EVIDENCE_VERIFIED,
            }
        )
    elif facts["stock"] <= 3:
        risks.append(
            {
                "code": "low_stock",
                "severity": SEVERITY_LOW,
                "title": "Limited stock remaining",
                "detail": f"Only {facts['stock']} unit(s) currently listed in stock.",
                "evidence_status": EVIDENCE_VERIFIED,
            }
        )

    # 2. Budget overrun.
    if budget.get("within_budget") is False:
        over_pct = float(budget.get("over_budget_pct") or 0.0)
        over_amt = abs(float(budget.get("difference") or 0.0))
        severity = SEVERITY_HIGH if over_pct > 15.0 else SEVERITY_MODERATE
        risks.append(
            {
                "code": "over_budget",
                "severity": severity,
                "title": "Exceeds your maximum budget",
                "detail": (
                    f"Catalogue price ₹{facts['price']:,.2f} exceeds your budget "
                    f"by ₹{over_amt:,.2f} ({over_pct:.1f}%)."
                ),
                "evidence_status": EVIDENCE_VERIFIED,
            }
        )

    # 3. Unverified requested features.
    unverified_features = [m["feature"] for m in feature_matches if not m["matched"]]
    if unverified_features:
        is_sparse = len((facts.get("description") or "").strip()) < SPARSE_DESCRIPTION_THRESHOLD
        severity = SEVERITY_INSUFFICIENT if is_sparse else SEVERITY_MODERATE
        joined = ", ".join(unverified_features)
        risks.append(
            {
                "code": "unverified_features",
                "severity": severity,
                "title": "Requested specification(s) not confirmed",
                "detail": (
                    f"The catalogue description does not confirm: {joined}. "
                    "This does not prove they are absent, only that evidence is unavailable."
                ),
                "evidence_status": EVIDENCE_INSUFFICIENT,
            }
        )
        evidence_limitations.append(
            f"Unverified feature(s) in catalogue text: {joined}."
        )

    # 4. Review / rating evidence.
    review_count = int(facts.get("review_count") or 0)
    if review_count == 0:
        risks.append(
            {
                "code": "no_review_evidence",
                "severity": SEVERITY_INSUFFICIENT,
                "title": "Insufficient customer review evidence",
                "detail": (
                    "This product has 0 customer reviews or ratings in the database. "
                    "No rating or complaint pattern was inferred."
                ),
                "evidence_status": EVIDENCE_INSUFFICIENT,
            }
        )
        evidence_limitations.append(
            "No customer reviews or ratings exist for this product in the database."
        )
    elif review_count < 3:
        risks.append(
            {
                "code": "limited_review_evidence",
                "severity": SEVERITY_INSUFFICIENT,
                "title": "Limited customer rating sample",
                "detail": (
                    f"Only {review_count} rating(s) exist in the database "
                    f"(average {facts['average_rating']:.2f}/5); sample size is too small for strong conclusions."
                ),
                "evidence_status": EVIDENCE_INSUFFICIENT,
            }
        )
        evidence_limitations.append(
            f"Rating evidence is based on only {review_count} rating(s)."
        )

    # 5. Missing catalogue metadata.
    if not facts.get("brand") or not str(facts["brand"]).strip():
        risks.append(
            {
                "code": "missing_brand",
                "severity": SEVERITY_INSUFFICIENT,
                "title": "Missing brand information",
                "detail": "The brand field is not populated in the catalogue for this product.",
                "evidence_status": EVIDENCE_INSUFFICIENT,
            }
        )
        evidence_limitations.append("Product brand metadata is missing.")

    desc_len = len((facts.get("description") or "").strip())
    if desc_len < SPARSE_DESCRIPTION_THRESHOLD:
        risks.append(
            {
                "code": "sparse_description",
                "severity": SEVERITY_INSUFFICIENT,
                "title": "Limited product description",
                "detail": (
                    f"Product description is brief ({desc_len} characters), limiting "
                    "how reliably requirements can be verified."
                ),
                "evidence_status": EVIDENCE_INSUFFICIENT,
            }
        )
        evidence_limitations.append(
            "Product description is concise and lacks structured technical specifications."
        )

    # 6. Cheaper better-matching alternative exists.
    cheaper_better = [
        alt
        for alt in alts
        if alt.get("price_delta", 0) < 0 and alt.get("score_delta", 0) > 0
    ]
    if cheaper_better:
        best = max(cheaper_better, key=lambda a: (a["score_delta"], -a["price_delta"]))
        savings = abs(float(best["price_delta"]))
        risks.append(
            {
                "code": "cheaper_better_alternative",
                "severity": SEVERITY_MODERATE,
                "title": "Cheaper better-matching alternative available",
                "detail": (
                    f"'{best['name']}' is ₹{savings:,.2f} cheaper and scores "
                    f"+{best['score_delta']:.1f} point(s) higher for your requirements."
                ),
                "evidence_status": EVIDENCE_INFERRED,
            }
        )

    # If no risks at all, explicitly record low concern.
    if not risks:
        risks.append(
            {
                "code": "no_major_concerns",
                "severity": SEVERITY_LOW,
                "title": "No major concerns detected",
                "detail": "Product is active, in stock, and aligns well with your stated criteria.",
                "evidence_status": EVIDENCE_INFERRED,
            }
        )

    # Determine overall risk level using transparent precedence.
    severities = {r["severity"] for r in risks}
    if SEVERITY_HIGH in severities:
        overall_risk = SEVERITY_HIGH
    elif SEVERITY_MODERATE in severities:
        overall_risk = SEVERITY_MODERATE
    elif SEVERITY_INSUFFICIENT in severities:
        overall_risk = SEVERITY_INSUFFICIENT
    else:
        overall_risk = SEVERITY_LOW

    # Always note the heuristic / non-spec nature of catalogue data.
    evidence_limitations.append(
        "Evaluation uses plain-text catalogue fields; structured technical specification tables are not present in the database."
    )

    return {
        "overall_risk_level": overall_risk,
        "risks": risks,
        "evidence_limitations": evidence_limitations,
    }


def classify_outcome(
    *,
    scoring_result: dict[str, Any],
    risk_result: dict[str, Any],
    alternatives: list[dict[str, Any]] | None = None,
) -> tuple[str, str]:
    """Derive a transparent final purchase outcome and concise rationale."""
    facts = scoring_result["facts"]
    score = float(scoring_result["suitability_score"])
    budget = scoring_result["budget_analysis"]
    risks = risk_result["risks"]
    alts = alternatives or []

    severities = {r["severity"] for r in risks}
    has_high_risk = SEVERITY_HIGH in severities
    has_insufficient = SEVERITY_INSUFFICIENT in severities
    best_alt_gain = max((float(a["score_delta"]) for a in alts), default=0.0)
    over_pct = float(budget.get("over_budget_pct") or 0.0)

    if not facts["is_active"]:
        return (
            OUTCOME_NOT_RECOMMENDED,
            "The selected product is inactive in the catalogue.",
        )
    if facts["stock"] <= 0:
        return (
            OUTCOME_NOT_RECOMMENDED,
            "The selected product is currently out of stock.",
        )
    if score < 40.0:
        return (
            OUTCOME_NOT_RECOMMENDED,
            f"Overall suitability score ({score:.1f}/100) is below the minimum threshold (40).",
        )
    if over_pct > 30.0 and best_alt_gain > 0:
        return (
            OUTCOME_NOT_RECOMMENDED,
            f"Price exceeds your budget by {over_pct:.1f}% and a better-matching in-stock alternative exists.",
        )
    if best_alt_gain >= 10.0:
        return (
            OUTCOME_CONSIDER_ALTS,
            f"An active in-stock alternative scores +{best_alt_gain:.1f} points higher for your requirements.",
        )
    if has_insufficient and score < 80.0 and (
        int(facts.get("review_count") or 0) == 0
        or len((facts.get("description") or "").strip()) < SPARSE_DESCRIPTION_THRESHOLD
    ):
        return (
            OUTCOME_REVIEW_MORE,
            "Suitability appears plausible, but missing review evidence or brief catalogue details prevent a confident match.",
        )
    if score < 75.0 or has_high_risk:
        return (
            OUTCOME_CONSIDER_ALTS,
            f"Suitability score is {score:.1f}/100 with concerns worth comparing against alternatives.",
        )
    return (
        OUTCOME_GOOD,
        f"Active, in-stock product scoring {score:.1f}/100 with no high-concern risks detected.",
    )
