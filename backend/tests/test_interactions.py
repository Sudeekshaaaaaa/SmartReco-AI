"""Tests for customer interaction tracking and validation rules."""

from backend.models.product import Product
from backend.tests.conftest import auth_headers


def test_interaction_tracking_rules_and_history(client, db_session, customer_user):
    active_product = Product(
        name="Smart Desk Lamp",
        description="Adjustable LED desk lamp",
        category="Home",
        price=1299,
        stock=10,
        is_active=True,
    )
    inactive_product = Product(
        name="Archived Lamp",
        description="Old inactive item",
        category="Home",
        price=899,
        stock=0,
        is_active=False,
    )
    db_session.add_all([active_product, inactive_product])
    db_session.commit()
    db_session.refresh(active_product)
    db_session.refresh(inactive_product)

    headers = auth_headers(client, customer_user.email, "CustomerPass123")

    # Inactive product rejected
    inactive_res = client.post(
        "/api/interactions/",
        headers=headers,
        json={"product_id": inactive_product.id, "interaction_type": "view"},
    )
    assert inactive_res.status_code == 404

    # Direct fake purchase rejected
    fake_purchase = client.post(
        "/api/interactions/",
        headers=headers,
        json={"product_id": active_product.id, "interaction_type": "purchase"},
    )
    assert fake_purchase.status_code == 400

    # Rating without value rejected; rating out of range rejected
    assert (
        client.post(
            "/api/interactions/",
            headers=headers,
            json={"product_id": active_product.id, "interaction_type": "rating"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/interactions/",
            headers=headers,
            json={
                "product_id": active_product.id,
                "interaction_type": "rating",
                "rating": 6,
            },
        ).status_code
        == 422
    )

    # View + rapid repeat view deduplication + Rating upsert
    v = client.post(
        "/api/interactions/",
        headers=headers,
        json={"product_id": active_product.id, "interaction_type": "view"},
    )
    assert v.status_code == 201
    v_dup = client.post(
        "/api/interactions/",
        headers=headers,
        json={"product_id": active_product.id, "interaction_type": "view"},
    )
    assert v_dup.status_code == 201
    assert v_dup.json()["id"] == v.json()["id"]

    r1 = client.post(
        "/api/interactions/",
        headers=headers,
        json={
            "product_id": active_product.id,
            "interaction_type": "rating",
            "rating": 3,
        },
    )
    assert r1.status_code == 201
    r2 = client.post(
        "/api/interactions/",
        headers=headers,
        json={
            "product_id": active_product.id,
            "interaction_type": "rating",
            "rating": 5,
        },
    )
    assert r2.status_code == 201
    assert r2.json()["id"] == r1.json()["id"]
    assert r2.json()["rating"] == 5.0

    # History & summary reflect exact counts
    hist = client.get("/api/interactions/", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()) == 2
    assert hist.json()[0]["product_name"] == "Smart Desk Lamp"

    summary = client.get("/api/interactions/summary", headers=headers)
    assert summary.status_code == 200
    assert summary.json()["total_interactions"] == 2
    assert summary.json()["by_type"] == {"view": 1, "rating": 1}
