"""Tests for live database admin analytics."""

from backend.models.product import Product
from backend.tests.conftest import auth_headers


def test_admin_analytics_uses_live_database_records(
    client, db_session, admin_user, customer_user
):
    p = Product(
        name="Analytics Watch",
        description="Smartwatch for analytics test",
        category="Wearables",
        price=3000,
        stock=4,
        is_active=True,
    )
    db_session.add(p)
    db_session.commit()
    db_session.refresh(p)

    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")

    # Customer cannot view admin analytics
    assert client.get("/api/analytics/overview", headers=cust_hdrs).status_code == 403

    # Record real view, review, cart -> order, and recommendation request
    client.post(
        "/api/interactions/",
        headers=cust_hdrs,
        json={"product_id": p.id, "interaction_type": "view"},
    )
    client.post(
        "/api/reviews/",
        headers=cust_hdrs,
        json={"product_id": p.id, "rating": 5, "comment": "Great watch!"},
    )
    client.post(
        "/api/cart/",
        headers=cust_hdrs,
        json={"product_id": p.id, "quantity": 2},
    )
    client.post("/api/orders/", headers=cust_hdrs, json={})
    client.get("/api/recommendations/?limit=3", headers=cust_hdrs)

    res = client.get("/api/analytics/overview?granularity=daily", headers=admin_hdrs)
    assert res.status_code == 200
    data = res.json()
    assert data["total_users"] == 2
    assert data["active_users"] == 2
    assert data["total_products"] == 1
    assert data["total_orders"] == 1
    assert data["total_revenue"] == 6000.0
    assert data["total_interactions"] >= 4
    assert data["most_viewed_products"][0]["name"] == "Analytics Watch"
    assert data["most_purchased_products"][0]["name"] == "Analytics Watch"
    assert data["highest_rated_products"][0]["average_rating"] == 5.0
    assert data["popular_categories"][0]["category"] == "Wearables"
    assert data["recommendation_usage"]["total_requests"] == 1
    assert len(data["interaction_trends"]) >= 1

    # Verify SQL-side weekly and monthly trend aggregation
    weekly = client.get(
        "/api/v1/analytics/overview?granularity=weekly", headers=admin_hdrs
    )
    assert weekly.status_code == 200
    assert weekly.json()["trend_granularity"] == "weekly"
    assert "-W" in weekly.json()["interaction_trends"][0]["period"]

    monthly = client.get(
        "/api/v1/analytics/overview?granularity=monthly", headers=admin_hdrs
    )
    assert monthly.status_code == 200
    assert monthly.json()["trend_granularity"] == "monthly"
    assert len(monthly.json()["interaction_trends"][0]["period"]) == 7
