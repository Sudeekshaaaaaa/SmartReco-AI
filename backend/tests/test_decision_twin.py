"""Comprehensive backend tests for SmartReco Decision Twin (Phases 1–3)."""

from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.core.security import hash_password
from backend.models.decision_report import DecisionReport
from backend.models.product import Product
from backend.models.recommendation_log import RecommendationLog
from backend.models.review import Review
from backend.models.user import User
from backend.services.decision_alternatives import discover_alternatives
from backend.services.decision_risk import (
    OUTCOME_CONSIDER_ALTS,
    OUTCOME_GOOD,
    OUTCOME_NOT_RECOMMENDED,
    OUTCOME_REVIEW_MORE,
    SEVERITY_HIGH,
    SEVERITY_INSUFFICIENT,
    classify_outcome,
    detect_purchase_risks,
)
from backend.services.decision_scoring import (
    EVIDENCE_INFERRED,
    EVIDENCE_INSUFFICIENT,
    EVIDENCE_VERIFIED,
    compute_active_weights,
    score_product_suitability,
)
from backend.tests.conftest import auth_headers


def _make_user(db: Session, email: str, password: str = "SecondPass123!") -> User:
    user = User(
        full_name="Second Customer",
        email=email,
        hashed_password=hash_password(password),
        role="customer",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _seed_catalog(db: Session) -> dict[str, Product]:
    items = {
        "good": Product(
            name="Pro Wireless Headphones",
            brand="SoundMax",
            description=(
                "Bluetooth wireless headphones with clear microphone for calls, "
                "active noise cancellation, and long battery life."
            ),
            category="Electronics",
            price=Decimal("2499.00"),
            discount_percentage=10,
            stock=12,
            is_active=True,
        ),
        "over": Product(
            name="Studio Overpriced Headset",
            brand="OtherBrand",
            description="Wired studio headset with padded ear cushions for audio editing.",
            category="Electronics",
            price=Decimal("4999.00"),
            discount_percentage=0,
            stock=5,
            is_active=True,
        ),
        "missing": Product(
            name="Mystery Earbuds",
            brand=None,
            description="Short text.",
            category="Electronics",
            price=Decimal("1999.00"),
            discount_percentage=0,
            stock=8,
            is_active=True,
        ),
        "oos": Product(
            name="Out of Stock Headphones",
            brand="SoundMax",
            description="Wireless headphones with microphone and long battery life.",
            category="Electronics",
            price=Decimal("2200.00"),
            discount_percentage=0,
            stock=0,
            is_active=True,
        ),
        "inactive": Product(
            name="Retired Headphones",
            brand="SoundMax",
            description="Wireless headphones with microphone and long battery life.",
            category="Electronics",
            price=Decimal("1800.00"),
            discount_percentage=0,
            stock=10,
            is_active=False,
        ),
        "alt": Product(
            name="EduComm Wireless Headset",
            brand="SoundMax",
            description=(
                "Bluetooth wireless headset with built-in microphone, noise cancellation, "
                "and 24-hour battery life for online classes."
            ),
            category="Electronics",
            price=Decimal("1899.00"),
            discount_percentage=20,
            stock=20,
            is_active=True,
        ),
    }
    db.add_all(items.values())
    db.flush()

    # Add 3 verified reviews to "good" product so it has sufficient rating evidence.
    for idx, rating in enumerate((5, 4, 5)):
        reviewer = User(
            full_name=f"Reviewer {idx}",
            email=f"reviewer{idx}@test.com",
            hashed_password=hash_password("ReviewerPass123!"),
            role="customer",
            is_active=True,
        )
        db.add(reviewer)
        db.flush()
        db.add(
            Review(
                user_id=reviewer.id,
                product_id=items["good"].id,
                rating=rating,
                comment="Verified test review",
            )
        )
    db.commit()
    return items


# ---------------------------------------------------------------------------
# Pure Scoring, Evidence, Risk & Outcome Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "priorities",
    [[], ["budget"], ["battery life", "rating"], ["microphone", "brand"], ["unknown"]],
)
def test_priority_weights_always_sum_to_100(priorities: list[str]) -> None:
    weights = compute_active_weights(priorities)
    assert round(sum(weights.values()), 2) == 100.0
    assert all(v > 0 for v in weights.values())


def test_scoring_determinism_and_evidence_labeling(db_session: Session) -> None:
    catalog = _seed_catalog(db_session)
    kwargs = dict(
        product=catalog["good"],
        stats={"average_rating": 4.67, "review_count": 3, "interaction_count": 3},
        max_budget=Decimal("3000"),
        usage_text="online classes",
        preferred_brand="SoundMax",
        required_features=["wireless", "mic", "battery life"],
        priorities=["microphone"],
    )
    run1 = score_product_suitability(**kwargs)
    run2 = score_product_suitability(**kwargs)

    assert run1["suitability_score"] == run2["suitability_score"]
    assert 0.0 <= run1["suitability_score"] <= 100.0
    assert run1["facts"]["evidence_status"] == EVIDENCE_VERIFIED
    assert run1["budget_analysis"]["evidence_status"] == EVIDENCE_VERIFIED
    assert run1["budget_analysis"]["within_budget"] is True
    assert all(m["matched"] for m in run1["feature_matches"])
    assert all(m["evidence_status"] == EVIDENCE_INFERRED for m in run1["feature_matches"])
    assert "NOT a scientifically validated probability" in run1["methodology_note"]

    risks = detect_purchase_risks(scoring_result=run1, alternatives=[])
    outcome, _ = classify_outcome(
        scoring_result=run1, risk_result=risks, alternatives=[]
    )
    assert outcome == OUTCOME_GOOD


def test_missing_review_and_metadata_produces_insufficient_data(
    db_session: Session,
) -> None:
    catalog = _seed_catalog(db_session)
    scoring = score_product_suitability(
        product=catalog["missing"],
        stats={"average_rating": None, "review_count": 0, "interaction_count": 0},
        max_budget=Decimal("3000"),
        usage_text="online classes",
        preferred_brand="SoundMax",
        required_features=["mic"],
    )
    rating_dim = next(d for d in scoring["dimensions"] if d["key"] == "rating")
    assert rating_dim["evidence_status"] == EVIDENCE_INSUFFICIENT
    assert scoring["facts"]["average_rating"] is None

    risks = detect_purchase_risks(scoring_result=scoring, alternatives=[])
    codes = {r["code"] for r in risks["risks"]}
    assert {
        "missing_brand",
        "sparse_description",
        "no_review_evidence",
        "unverified_features",
    } <= codes
    assert any(r["severity"] == SEVERITY_INSUFFICIENT for r in risks["risks"])
    outcome, _ = classify_outcome(
        scoring_result=scoring, risk_result=risks, alternatives=[]
    )
    assert outcome in (OUTCOME_REVIEW_MORE, OUTCOME_CONSIDER_ALTS)


def test_out_of_stock_and_inactive_products_not_recommended(
    db_session: Session,
) -> None:
    catalog = _seed_catalog(db_session)
    for key, expected_code in (("oos", "out_of_stock"), ("inactive", "product_inactive")):
        scoring = score_product_suitability(
            product=catalog[key],
            stats=None,
            max_budget=Decimal("3000"),
        )
        risks = detect_purchase_risks(scoring_result=scoring, alternatives=[])
        outcome, _ = classify_outcome(
            scoring_result=scoring, risk_result=risks, alternatives=[]
        )
        assert expected_code in {r["code"] for r in risks["risks"]}
        assert risks["overall_risk_level"] == SEVERITY_HIGH
        assert outcome == OUTCOME_NOT_RECOMMENDED


def test_alternative_discovery_read_only_and_bounded(db_session: Session) -> None:
    catalog = _seed_catalog(db_session)
    target = catalog["over"]
    target_scoring = score_product_suitability(
        product=target,
        stats={"average_rating": None, "review_count": 0, "interaction_count": 0},
        max_budget=Decimal("3000"),
        usage_text="online classes",
        preferred_brand="SoundMax",
        required_features=["wireless", "mic", "battery life"],
    )
    logs_before = db_session.query(RecommendationLog).count()

    alts = discover_alternatives(
        db_session,
        target_product=target,
        target_scoring=target_scoring,
        max_budget=Decimal("3000"),
        usage_text="online classes",
        preferred_brand="SoundMax",
        required_features=["wireless", "mic", "battery life"],
        limit=3,
    )

    logs_after = db_session.query(RecommendationLog).count()
    assert logs_before == logs_after == 0
    assert 1 <= len(alts) <= 3
    returned_ids = {a["product_id"] for a in alts}
    assert target.id not in returned_ids
    assert catalog["oos"].id not in returned_ids
    assert catalog["inactive"].id not in returned_ids
    assert alts[0]["price_delta"] < 0 and alts[0]["score_delta"] > 0

    risks = detect_purchase_risks(scoring_result=target_scoring, alternatives=alts)
    assert "cheaper_better_alternative" in {r["code"] for r in risks["risks"]}


# ---------------------------------------------------------------------------
# API Auth, Persistence, Simulation, Isolation & Error Handling Tests
# ---------------------------------------------------------------------------


def test_all_decision_endpoints_require_authentication(client: TestClient) -> None:
    for method, path, body in (
        ("POST", "/api/v1/decisions/evaluate", {"product_id": 1}),
        ("POST", "/api/v1/decisions/simulate", {"requirements": {"product_id": 1}}),
        ("GET", "/api/v1/decisions/history", None),
        ("GET", "/api/v1/decisions/history/1", None),
        ("DELETE", "/api/v1/decisions/history/1", None),
        ("DELETE", "/api/v1/decisions/history", None),
    ):
        resp = client.request(method, path, json=body)
        assert resp.status_code == 401, f"{method} {path} returned {resp.status_code}"


def test_evaluate_persists_report_without_recommendation_log_writes(
    client: TestClient,
    db_session: Session,
    customer_user: User,
) -> None:
    catalog = _seed_catalog(db_session)
    headers = auth_headers(client, customer_user.email, "CustomerPass123")

    res = client.post(
        "/api/v1/decisions/evaluate",
        headers=headers,
        json={
            "product_id": catalog["good"].id,
            "replacement_product_id": catalog["missing"].id,
            "usage_text": "online classes",
            "max_budget": 3000,
            "preferred_brand": "SoundMax",
            "required_features": ["wireless", "mic", "battery life"],
            "priorities": ["microphone"],
        },
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["persisted"] is True
    assert isinstance(body["report_id"], int)
    assert body["selected_product"]["product_id"] == catalog["good"].id
    assert body["selected_product"]["evidence_status"] == EVIDENCE_VERIFIED
    assert body["replacement_product"]["product_id"] == catalog["missing"].id
    assert body["outcome"] == OUTCOME_GOOD
    assert len(body["dimensions"]) == 5
    assert db_session.query(DecisionReport).count() == 1
    assert db_session.query(RecommendationLog).count() == 0


def test_simulate_does_not_persist_or_log_recommendations(
    client: TestClient,
    db_session: Session,
    customer_user: User,
) -> None:
    catalog = _seed_catalog(db_session)
    headers = auth_headers(client, customer_user.email, "CustomerPass123")

    res = client.post(
        "/api/v1/decisions/simulate",
        headers=headers,
        json={
            "requirements": {
                "product_id": catalog["over"].id,
                "usage_text": "online classes",
                "max_budget": 3000,
                "required_features": ["wireless", "mic"],
            },
            "overrides": {
                "budget_delta": 2500,
                "top_priority": "budget",
            },
        },
    )
    assert res.status_code == 200, res.text
    sim = res.json()
    assert sim["persisted"] is False
    assert sim["simulated_report"]["persisted"] is False
    assert sim["simulated_score"] > sim["baseline_score"]
    assert sim["score_delta"] > 0
    assert db_session.query(DecisionReport).count() == 0
    assert db_session.query(RecommendationLog).count() == 0


def test_invalid_inputs_and_missing_products(
    client: TestClient,
    db_session: Session,
    customer_user: User,
) -> None:
    headers = auth_headers(client, customer_user.email, "CustomerPass123")
    assert (
        client.post(
            "/api/v1/decisions/evaluate",
            headers=headers,
            json={"product_id": 99999},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/v1/decisions/evaluate",
            headers=headers,
            json={"product_id": 0, "max_budget": -100},
        ).status_code
        == 422
    )

    catalog = _seed_catalog(db_session)
    assert (
        client.post(
            "/api/v1/decisions/evaluate",
            headers=headers,
            json={
                "product_id": catalog["good"].id,
                "replacement_product_id": 88888,
            },
        ).status_code
        == 404
    )


def test_history_crud_and_cross_user_isolation(
    client: TestClient,
    db_session: Session,
    customer_user: User,
) -> None:
    catalog = _seed_catalog(db_session)
    other_user = _make_user(db_session, "other@test.com", "OtherPass123!")

    alice_headers = auth_headers(client, customer_user.email, "CustomerPass123")
    bob_headers = auth_headers(client, other_user.email, "OtherPass123!")

    r1 = client.post(
        "/api/v1/decisions/evaluate",
        headers=alice_headers,
        json={"product_id": catalog["good"].id, "max_budget": 3000},
    )
    r2 = client.post(
        "/api/v1/decisions/evaluate",
        headers=alice_headers,
        json={"product_id": catalog["missing"].id, "max_budget": 2500},
    )
    assert r1.status_code == 201 and r2.status_code == 201
    report_id = r1.json()["report_id"]

    # Bob cannot list, view, delete, or clear Alice's reports.
    assert client.get("/api/v1/decisions/history", headers=bob_headers).json()["total"] == 0
    assert (
        client.get(f"/api/v1/decisions/history/{report_id}", headers=bob_headers).status_code
        == 404
    )
    assert (
        client.delete(f"/api/v1/decisions/history/{report_id}", headers=bob_headers).status_code
        == 404
    )
    assert (
        client.delete("/api/v1/decisions/history", headers=bob_headers).json()["deleted_count"]
        == 0
    )

    # Alice sees both reports, fetches one, deletes one, then clears the rest.
    alice_hist = client.get(
        "/api/v1/decisions/history?page=1&page_size=10", headers=alice_headers
    ).json()
    assert alice_hist["total"] == 2
    assert len(alice_hist["items"]) == 2
    assert (
        client.get(f"/api/v1/decisions/history/{report_id}", headers=alice_headers).status_code
        == 200
    )
    assert (
        client.delete(
            f"/api/v1/decisions/history/{report_id}", headers=alice_headers
        ).json()["deleted_count"]
        == 1
    )
    assert (
        client.get(f"/api/v1/decisions/history/{report_id}", headers=alice_headers).status_code
        == 404
    )
    assert (
        client.delete("/api/v1/decisions/history", headers=alice_headers).json()["deleted_count"]
        == 1
    )
    assert client.get("/api/v1/decisions/history", headers=alice_headers).json()["total"] == 0
