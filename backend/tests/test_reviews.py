"""Tests for product ratings, reviews, authorization, and product stats sync."""

from backend.models.product import Product
from backend.tests.conftest import auth_headers


def test_reviews_crud_authorization_and_aggregation(
    client, db_session, customer_user, admin_user
):
    prod = Product(
        name="Studio Headphones",
        description="Closed-back wired studio monitoring headphones",
        category="Audio",
        price=5999,
        stock=10,
        is_active=True,
    )
    db_session.add(prod)
    db_session.commit()
    db_session.refresh(prod)

    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")

    created = client.post(
        "/api/reviews/",
        headers=cust_hdrs,
        json={
            "product_id": prod.id,
            "rating": 4,
            "comment": "Very clear mids and comfortable earcups.",
        },
    )
    assert created.status_code == 201
    rid = created.json()["id"]

    # Duplicate review blocked
    dup = client.post(
        "/api/reviews/",
        headers=cust_hdrs,
        json={"product_id": prod.id, "rating": 5},
    )
    assert dup.status_code == 409

    # Another user cannot edit customer's review
    forbidden = client.put(
        f"/api/reviews/{rid}",
        headers=admin_hdrs,
        json={"rating": 1},
    )
    assert forbidden.status_code == 403

    # Owner updates rating to 5
    updated = client.put(
        f"/api/reviews/{rid}",
        headers=cust_hdrs,
        json={"rating": 5, "comment": "Updated after 1 week: 5 stars!"},
    )
    assert updated.status_code == 200
    assert updated.json()["rating"] == 5

    summary = client.get(f"/api/reviews/product/{prod.id}")
    assert summary.status_code == 200
    assert summary.json()["average_rating"] == 5.0
    assert summary.json()["review_count"] == 1

    # Product response reflects average rating
    prod_res = client.get(f"/api/products/{prod.id}")
    assert prod_res.json()["average_rating"] == 5.0
    assert prod_res.json()["review_count"] == 1

    # Owner deletes review -> review and mirrored rating interaction are removed
    deleted = client.delete(f"/api/reviews/{rid}", headers=cust_hdrs)
    assert deleted.status_code == 204

    after_summary = client.get(f"/api/reviews/product/{prod.id}")
    assert after_summary.status_code == 200
    assert after_summary.json()["average_rating"] is None
    assert after_summary.json()["review_count"] == 0

    rating_history = client.get(
        "/api/interactions/",
        headers=cust_hdrs,
        params={"interaction_type": "rating"},
    )
    assert rating_history.status_code == 200
    assert rating_history.json() == []
