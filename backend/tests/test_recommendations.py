"""Tests for User-CF, Item-CF, Hybrid recommendations, Cold-Start fallback, and Similar products."""

from backend.core.security import hash_password
from backend.models.interaction import Interaction
from backend.models.product import Product
from backend.models.user import User
from backend.tests.conftest import auth_headers


def _seed_cf_scenario(db_session):
    u1 = User(
        full_name="Customer One",
        email="u1@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    u2 = User(
        full_name="Customer Two",
        email="u2@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    u3 = User(
        full_name="Cold Start Customer",
        email="u3@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    p1 = Product(
        name="Wireless Headphones",
        description="Bluetooth over-ear headphones",
        category="Audio",
        price=2500,
        stock=10,
        is_active=True,
    )
    p2 = Product(
        name="DAC Amplifier",
        description="Portable USB-C headphone DAC",
        category="Audio",
        price=3500,
        stock=8,
        is_active=True,
    )
    p3 = Product(
        name="Desk Stand",
        description="Aluminum headphone stand",
        category="Accessories",
        price=999,
        stock=15,
        is_active=True,
    )
    p_inactive = Product(
        name="Discontinued Speaker",
        description="Inactive product",
        category="Audio",
        price=1999,
        stock=5,
        is_active=False,
    )
    db_session.add_all([u1, u2, u3, p1, p2, p3, p_inactive])
    db_session.commit()
    for obj in (u1, u2, u3, p1, p2, p3, p_inactive):
        db_session.refresh(obj)

    # u1 & u2 share p1, p3; u2 also purchased p2 -> p2 should be recommended to u1
    interactions = [
        Interaction(user_id=u1.id, product_id=p1.id, interaction_type="purchase"),
        Interaction(user_id=u1.id, product_id=p3.id, interaction_type="view"),
        Interaction(user_id=u2.id, product_id=p1.id, interaction_type="purchase"),
        Interaction(user_id=u2.id, product_id=p3.id, interaction_type="click"),
        Interaction(user_id=u2.id, product_id=p2.id, interaction_type="purchase"),
        Interaction(user_id=u2.id, product_id=p_inactive.id, interaction_type="purchase"),
    ]
    db_session.add_all(interactions)
    db_session.commit()
    return u1, u2, u3, p1, p2, p3, p_inactive


def test_hybrid_user_item_cf_and_cold_start_fallback(client, db_session):
    u1, _u2, u3, p1, p2, _p3, p_inactive = _seed_cf_scenario(db_session)

    # u1 receives personalized CF recommendation for p2 (and never inactive product)
    u1_hdrs = auth_headers(client, u1.email, "Pass123456")
    res = client.get("/api/recommendations/?limit=5&strategy=hybrid", headers=u1_hdrs)
    assert res.status_code == 200
    items = res.json()
    assert len(items) >= 1
    top = items[0]
    assert top["product"]["id"] == p2.id
    assert top["is_fallback"] is False
    assert all(item["product"]["id"] != p_inactive.id for item in items)

    # User-CF Pearson mode also works without NaN failures
    pearson_res = client.get(
        "/api/recommendations/?limit=5&strategy=user_cf&similarity=pearson",
        headers=u1_hdrs,
    )
    assert pearson_res.status_code == 200
    assert pearson_res.json()[0]["product"]["id"] == p2.id

    # Cold-start user u3 gets popularity fallback (never empty!) clearly flagged
    u3_hdrs = auth_headers(client, u3.email, "Pass123456")
    cold_res = client.get("/api/recommendations/?limit=3", headers=u3_hdrs)
    assert cold_res.status_code == 200
    cold_items = cold_res.json()
    assert len(cold_items) == 3
    assert all(item["is_fallback"] is True for item in cold_items)
    assert all("fallback" in item["strategy"] for item in cold_items)

    # Similar products endpoint uses item-based CF
    sim_res = client.get(f"/api/recommendations/similar/{p1.id}?limit=2", headers=u1_hdrs)
    assert sim_res.status_code == 200
    assert len(sim_res.json()) == 2
    assert sim_res.json()[0]["product"]["id"] != p1.id


def test_pearson_similarity_uses_nonzero_interacted_items_only():
    import pandas as pd
    from backend.ml.user_cf import compute_user_similarity_matrix

    # u1 & u2 agree on relative order (item 1 > item 2); u3 has opposite preference
    # u4 has constant interacted values -> zero variance -> 0 similarity, no NaNs
    matrix = pd.DataFrame(
        {
            101: [5.0, 5.0, 1.0, 3.0],
            102: [1.0, 1.0, 5.0, 3.0],
            103: [0.0, 4.0, 0.0, 0.0],
            104: [0.0, 0.0, 4.0, 0.0],
        },
        index=[1, 2, 3, 4],
    )
    sim = compute_user_similarity_matrix(matrix, method="pearson")
    assert not sim.isna().any().any()
    assert sim.loc[1, 2] > 0.5
    assert sim.loc[1, 3] < 0.0
    assert sim.loc[1, 4] == 0.0
    assert sim.loc[4, 4] == 0.0


def test_recommendations_exclude_already_interacted_and_handle_sparse_category_fallback(
    client, db_session
):
    u_sparse = User(
        full_name="Sparse User",
        email="sparse@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    u_all_seen = User(
        full_name="All Seen User",
        email="allseen@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    p_audio_1 = Product(
        name="Audio Item 1",
        description="First audio item",
        category="Audio",
        price=1500,
        stock=10,
        is_active=True,
    )
    p_audio_2 = Product(
        name="Audio Item 2",
        description="Second audio item",
        category="Audio",
        price=2500,
        stock=10,
        is_active=True,
    )
    p_home = Product(
        name="Home Item",
        description="Home category item",
        category="Home",
        price=999,
        stock=10,
        is_active=True,
    )
    db_session.add_all([u_sparse, u_all_seen, p_audio_1, p_audio_2, p_home])
    db_session.commit()
    for obj in (u_sparse, u_all_seen, p_audio_1, p_audio_2, p_home):
        db_session.refresh(obj)

    # Sparse user interacted only with p_audio_1; another user only interacted with p_home -> zero CF overlap
    u_other = User(
        full_name="Other Category User",
        email="othercat@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    db_session.add(u_other)
    db_session.commit()
    db_session.refresh(u_other)

    db_session.add(
        Interaction(
            user_id=u_sparse.id,
            product_id=p_audio_1.id,
            interaction_type="view",
        )
    )
    db_session.add(
        Interaction(
            user_id=u_other.id,
            product_id=p_home.id,
            interaction_type="purchase",
        )
    )
    db_session.commit()

    sparse_hdrs = auth_headers(client, u_sparse.email, "Pass123456")
    sparse_res = client.get("/api/v1/recommendations/?limit=5", headers=sparse_hdrs)
    assert sparse_res.status_code == 200
    sparse_items = sparse_res.json()
    assert [item["product"]["id"] for item in sparse_items] == [
        p_audio_2.id,
        p_home.id,
    ]
    assert sparse_items[0]["strategy"] == "category_popularity_fallback"
    assert all(item["is_fallback"] is True for item in sparse_items)

    # All-seen user interacted with all 3 active products -> must not receive already-interacted items
    for pid in (p_audio_1.id, p_audio_2.id, p_home.id):
        db_session.add(
            Interaction(
                user_id=u_all_seen.id,
                product_id=pid,
                interaction_type="purchase",
            )
        )
    db_session.commit()

    all_seen_hdrs = auth_headers(client, u_all_seen.email, "Pass123456")
    seen_res = client.get("/api/v1/recommendations/?limit=5", headers=all_seen_hdrs)
    assert seen_res.status_code == 200
    assert seen_res.json() == []


def test_hybrid_blended_score_matches_documented_formula(db_session):
    from backend.ml.hybrid_recommender import recommend_hybrid

    u1, _u2, _u3, p1, p2, _p3, _p_inactive = _seed_cf_scenario(db_session)
    recs, overall = recommend_hybrid(db_session, user_id=u1.id, limit=5)
    assert overall == "hybrid"
    assert len(recs) == 1
    top = recs[0]
    assert top["product"].id == p2.id
    b = top["breakdown"]
    expected = round(0.55 * b["user_cf"] + 0.35 * b["item_cf"] + 0.10 * b["popularity"], 4)
    assert top["recommendation_score"] == expected
    assert top["product"].id != p1.id


def test_recommendations_integrate_with_full_seeded_catalog(client, db_session):
    from scripts.seed_catalog import seed_products

    summary = seed_products(db_session)
    assert summary["active_products"] >= 100

    cold_user = User(
        full_name="New Cold User",
        email="cold100@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    db_session.add(cold_user)
    db_session.commit()

    hdrs = auth_headers(client, cold_user.email, "Pass123456")
    res = client.get("/api/v1/recommendations/?limit=12", headers=hdrs)
    assert res.status_code == 200
    items = res.json()
    assert len(items) == 12
    assert all(item["is_fallback"] is True for item in items)
    assert all(item["product"]["is_active"] is True for item in items)
