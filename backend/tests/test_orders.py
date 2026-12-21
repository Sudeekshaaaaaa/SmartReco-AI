"""Tests for transactional orders, stock updates, purchase interactions, and cancellations."""

from backend.models.product import Product
from backend.tests.conftest import auth_headers


def test_order_checkout_stock_snapshot_and_cancel(
    client, db_session, customer_user, admin_user
):
    prod = Product(
        name="Mechanical Keyboard",
        description="Hot-swappable compact mechanical keyboard",
        category="Peripherals",
        price=4500,
        stock=5,
        is_active=True,
    )
    db_session.add(prod)
    db_session.commit()
    db_session.refresh(prod)

    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")

    # Add to cart and checkout
    assert (
        client.post(
            "/api/cart/", headers=cust_hdrs, json={"product_id": prod.id, "quantity": 2}
        ).status_code
        == 201
    )

    order_res = client.post(
        "/api/orders/",
        headers=cust_hdrs,
        json={"shipping_address": "123 MG Road, Bengaluru"},
    )
    assert order_res.status_code == 201
    order = order_res.json()
    assert order["status"] == "pending"
    assert float(order["total_amount"]) == 9000.0
    assert order["items"][0]["product_name_snapshot"] == "Mechanical Keyboard"
    assert float(order["items"][0]["unit_price_snapshot"]) == 4500.0

    # Cart cleared & stock decremented
    assert client.get("/api/cart/", headers=cust_hdrs).json()["items"] == []
    assert client.get(f"/api/products/{prod.id}").json()["stock"] == 3

    # Genuine purchase interaction recorded automatically
    hist = client.get(
        "/api/interactions/",
        headers=cust_hdrs,
        params={"interaction_type": "purchase"},
    )
    assert hist.status_code == 200
    assert len(hist.json()) == 1

    # Customer cannot mark order shipped
    assert (
        client.patch(
            f"/api/orders/{order['id']}/status",
            headers=cust_hdrs,
            json={"status": "shipped"},
        ).status_code
        == 403
    )

    # Customer cancels pending order -> stock restored and purchase interaction removed
    cancelled = client.patch(
        f"/api/orders/{order['id']}/status",
        headers=cust_hdrs,
        json={"status": "cancelled"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert client.get(f"/api/products/{prod.id}").json()["stock"] == 5

    hist_after_cancel = client.get(
        "/api/interactions/",
        headers=cust_hdrs,
        params={"interaction_type": "purchase"},
    )
    assert hist_after_cancel.status_code == 200
    assert hist_after_cancel.json() == []

    # Explicit empty items list is rejected rather than checking out cart
    empty_order = client.post("/api/orders/", headers=cust_hdrs, json={"items": []})
    assert empty_order.status_code == 400

    # Admin can view all orders
    admin_orders = client.get("/api/orders/admin/all", headers=admin_hdrs)
    assert admin_orders.status_code == 200
    assert len(admin_orders.json()) == 1
