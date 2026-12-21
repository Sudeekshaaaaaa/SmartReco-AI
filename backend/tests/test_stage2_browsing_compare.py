"""Tests for Stage 2: Recently Viewed Products and Product Comparison."""

from backend.core.security import hash_password
from backend.models.interaction import Interaction
from backend.models.product import Product
from backend.models.user import User
from backend.tests.conftest import auth_headers


def _make_customer(db_session, email: str, name: str = "Customer") -> User:
    user = User(
        full_name=name,
        email=email,
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def _make_product(
    db_session,
    *,
    name: str,
    category: str = "Audio",
    brand: str | None = "Acme",
    price: float = 1999.0,
    discount_percentage: int = 10,
    stock: int = 12,
    is_active: bool = True,
    description: str = "High fidelity driver; Bluetooth 5.3; 30h battery",
) -> Product:
    prod = Product(
        name=name,
        brand=brand,
        description=description,
        category=category,
        price=price,
        discount_percentage=discount_percentage,
        stock=stock,
        is_active=is_active,
    )
    db_session.add(prod)
    db_session.commit()
    db_session.refresh(prod)
    return prod


def test_recently_viewed_dedup_chronological_isolation_and_clear(client, db_session):
    u1 = _make_customer(db_session, "rv1@test.com", "Viewer One")
    u2 = _make_customer(db_session, "rv2@test.com", "Viewer Two")
    p1 = _make_product(db_session, name="Studio Headphones")
    p2 = _make_product(db_session, name="USB-C DAC", price=2499.0)
    p_inactive = _make_product(db_session, name="Retired Amp", is_active=False)

    h1 = auth_headers(client, u1.email, "Pass123456")
    h2 = auth_headers(client, u2.email, "Pass123456")

    # Unauthenticated access rejected
    assert client.get("/api/v1/recently-viewed/").status_code in {401, 403}

    # Recording via interaction "view" syncs into recently_viewed_products
    r_int = client.post(
        "/api/v1/interactions/",
        json={"product_id": p1.id, "interaction_type": "view"},
        headers=h1,
    )
    assert r_int.status_code == 201

    # Rapid repeat view within 60s updates timestamp without duplicating or inflating count
    r_dup = client.post(
        "/api/v1/recently-viewed/",
        json={"product_id": p1.id},
        headers=h1,
    )
    assert r_dup.status_code == 201
    assert r_dup.json()["view_count"] == 1

    # Viewing p2 puts p2 first chronologically
    r_p2 = client.post(
        "/api/v1/recently-viewed/",
        json={"product_id": p2.id},
        headers=h1,
    )
    assert r_p2.status_code == 201

    # Inactive product cannot be added
    assert (
        client.post(
            "/api/v1/recently-viewed/",
            json={"product_id": p_inactive.id},
            headers=h1,
        ).status_code
        == 404
    )

    # User 2 records p1 separately
    assert (
        client.post(
            "/api/v1/recently-viewed/",
            json={"product_id": p1.id},
            headers=h2,
        ).status_code
        == 201
    )

    list_res = client.get("/api/v1/recently-viewed/", headers=h1)
    assert list_res.status_code == 200
    payload = list_res.json()
    assert payload["total"] == 2
    assert [item["product_id"] for item in payload["items"]] == [p2.id, p1.id]

    # Soft-deactivating p2 hides it from recently viewed automatically
    p2.is_active = False
    db_session.commit()
    after_hide = client.get("/api/v1/recently-viewed/", headers=h1).json()
    assert [item["product_id"] for item in after_hide["items"]] == [p1.id]

    # User 1 cannot remove User 2's item if User 1 doesn't own it
    assert (
        client.delete(f"/api/v1/recently-viewed/{p2.id}", headers=h2).status_code
        == 404
    )

    # Remove single item for User 1; User 2 remains intact
    assert (
        client.delete(f"/api/v1/recently-viewed/{p1.id}", headers=h1).status_code
        == 204
    )
    assert client.get("/api/v1/recently-viewed/", headers=h1).json()["total"] == 0
    assert client.get("/api/v1/recently-viewed/", headers=h2).json()["total"] == 1

    # Add back and clear all (removes both p1 and previously deactivated p2); interactions remain intact
    client.post("/api/v1/recently-viewed/", json={"product_id": p1.id}, headers=h1)
    clear_res = client.delete("/api/v1/recently-viewed/", headers=h1)
    assert clear_res.status_code == 200
    assert clear_res.json()["cleared_count"] == 2
    assert client.get("/api/v1/recently-viewed/", headers=h1).json()["total"] == 0
    assert client.get("/api/v1/recently-viewed/", headers=h2).json()["total"] == 1

    # Original interaction audit log for u1 + p1 is untouched
    interaction_rows = (
        db_session.query(Interaction)
        .filter(Interaction.user_id == u1.id, Interaction.product_id == p1.id)
        .all()
    )
    assert len(interaction_rows) == 1


def test_recently_viewed_influences_recommendation_personalization(client, db_session):
    u = _make_customer(db_session, "rvrec@test.com", "Recent Rec User")
    p_watch_1 = _make_product(db_session, name="SmartWatch Pro", category="Wearables", price=2999)
    p_watch_2 = _make_product(db_session, name="Fitness Band", category="Wearables", price=1499)
    p_kitchen = _make_product(db_session, name="Espresso Kettle", category="Kitchen", price=2499)

    hdrs = auth_headers(client, u.email, "Pass123456")
    assert (
        client.post(
            "/api/v1/recently-viewed/",
            json={"product_id": p_watch_1.id},
            headers=hdrs,
        ).status_code
        == 201
    )

    rec_res = client.get("/api/v1/recommendations/?limit=3", headers=hdrs)
    assert rec_res.status_code == 200
    recs = rec_res.json()
    assert len(recs) == 3
    # Wearables item should rank ahead of Kitchen due to recently viewed category
    wearable_idx = next(i for i, r in enumerate(recs) if r["product"]["id"] == p_watch_2.id)
    kitchen_idx = next(i for i, r in enumerate(recs) if r["product"]["id"] == p_kitchen.id)
    assert wearable_idx < kitchen_idx
    assert "Wearables" in recs[wearable_idx]["reason"]


def test_product_comparison_accuracy_limits_and_missing_fields(client, db_session):
    p1 = _make_product(
        db_session,
        name="Budget Earbuds",
        brand=None,
        category="Audio",
        price=1299.0,
        discount_percentage=20,
        stock=15,
    )
    p2 = _make_product(
        db_session,
        name="Pro Earbuds",
        brand="SoundMax",
        category="Audio",
        price=3499.0,
        discount_percentage=5,
        stock=3,
    )
    p3 = _make_product(db_session, name="Speaker Mini", category="Audio", price=1999.0)
    p4 = _make_product(db_session, name="Gaming Headset", category="Audio", price=2999.0)
    p5 = _make_product(db_session, name="Studio Mic", category="Audio", price=4999.0)
    p_inactive = _make_product(db_session, name="Old Buds", is_active=False)

    # Duplicate IDs deduplicate cleanly; missing brand & rating stay null (not fabricated)
    res = client.get(f"/api/v1/products/compare?ids={p1.id},{p1.id},{p2.id}")
    assert res.status_code == 200
    body = res.json()
    assert len(body["items"]) == 2
    assert body["lowest_price_product_id"] == p1.id
    assert body["highest_discount_product_id"] == p1.id

    diff_map = {d["field"]: d for d in body["differences"]}
    assert diff_map["price"]["has_difference"] is True
    assert diff_map["category"]["has_difference"] is False
    assert diff_map["brand"]["values"][str(p1.id)] is None
    assert diff_map["brand"]["values"][str(p2.id)] == "SoundMax"
    assert diff_map["average_rating"]["values"][str(p1.id)] is None
    assert diff_map["availability_status"]["values"][str(p2.id)] == "Low Stock (3 left)"

    # Up to 4 products allowed
    ok4 = client.get(
        f"/api/v1/products/compare?ids={p1.id},{p2.id},{p3.id},{p4.id}"
    )
    assert ok4.status_code == 200
    assert len(ok4.json()["items"]) == 4

    # 5 distinct products rejected
    too_many = client.get(
        f"/api/v1/products/compare?ids={p1.id},{p2.id},{p3.id},{p4.id},{p5.id}"
    )
    assert too_many.status_code == 400

    # Invalid ID or inactive product rejected
    assert client.get("/api/v1/products/compare?ids=abc,1").status_code == 400
    assert (
        client.get(f"/api/v1/products/compare?ids={p1.id},{p_inactive.id}").status_code
        == 404
    )
