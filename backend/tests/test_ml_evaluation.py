"""Tests for leak-free ML offline evaluation metrics and endpoint."""

from datetime import datetime, timedelta, timezone

from backend.core.security import hash_password
from backend.ml.evaluator import (
    average_precision_at_k,
    ndcg_at_k,
    precision_at_k,
    recall_at_k,
)
from backend.models.interaction import Interaction
from backend.models.product import Product
from backend.models.user import User
from backend.tests.conftest import auth_headers


def test_ranking_metric_math():
    recs = [10, 20, 30, 40]
    rel = {20, 40}
    assert precision_at_k(recs, rel, 4) == 0.5
    assert recall_at_k(recs, rel, 4) == 1.0
    # AP: hit at rank 2 (1/2) + hit at rank 4 (2/4) -> (0.5 + 0.5)/2 = 0.5
    assert round(average_precision_at_k(recs, rel, 4), 4) == 0.5
    assert 0.0 < ndcg_at_k(recs, rel, 4) <= 1.0


def test_offline_evaluation_endpoint(client, db_session, admin_user):
    now = datetime.now(timezone.utc)
    users = []
    for idx in range(3):
        u = User(
            full_name=f"Eval User {idx}",
            email=f"eval{idx}@test.com",
            hashed_password=hash_password("Pass123456"),
            role="customer",
            is_active=True,
        )
        users.append(u)
    products = [
        Product(
            name=f"Eval Product {i}",
            description="Evaluation test item",
            category="Electronics" if i < 2 else "Home",
            price=1000 + i * 100,
            stock=10,
            is_active=True,
        )
        for i in range(4)
    ]
    db_session.add_all(users + products)
    db_session.commit()
    for obj in users + products:
        db_session.refresh(obj)

    # Create temporal interactions (>= 2 distinct items per customer)
    events = [
        Interaction(user_id=users[0].id, product_id=products[0].id, interaction_type="view", created_at=now - timedelta(days=5)),
        Interaction(user_id=users[0].id, product_id=products[1].id, interaction_type="purchase", created_at=now - timedelta(days=1)),
        Interaction(user_id=users[1].id, product_id=products[0].id, interaction_type="purchase", created_at=now - timedelta(days=4)),
        Interaction(user_id=users[1].id, product_id=products[1].id, interaction_type="cart", created_at=now - timedelta(days=2)),
        Interaction(user_id=users[1].id, product_id=products[2].id, interaction_type="purchase", created_at=now - timedelta(hours=6)),
        Interaction(user_id=users[2].id, product_id=products[0].id, interaction_type="view", created_at=now - timedelta(days=3)),
        Interaction(user_id=users[2].id, product_id=products[2].id, interaction_type="purchase", created_at=now - timedelta(hours=2)),
    ]
    db_session.add_all(events)
    db_session.commit()

    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")
    res = client.get("/api/v1/recommendations/evaluate?k=3", headers=admin_hdrs)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["evaluation_scope"] == "live_database"
    assert body["evaluated_users"] == 3
    assert body["split_cutoff_timestamp"] is not None
    # Cutoff must be strictly earlier than the most recent held-out event (now - 2h)
    cutoff_dt = datetime.fromisoformat(body["split_cutoff_timestamp"])
    assert cutoff_dt < now - timedelta(hours=2)

    for strat in ("user_cf", "item_cf", "hybrid", "popularity_baseline"):
        assert strat in body["strategies"]
        assert "precision@3" in body["strategies"][strat]
        assert "ndcg@3" in body["strategies"][strat]
        assert "coverage" in body["strategies"][strat]
        assert "diversity" in body["strategies"][strat]


def test_offline_evaluation_reports_insufficient_data_honestly(
    client, db_session, admin_user
):
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")
    res = client.get("/api/v1/recommendations/evaluate?k=5", headers=admin_hdrs)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "insufficient_data"
    assert body["evaluation_scope"] == "live_database"
    assert body["strategies"] == {}
