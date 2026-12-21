"""Tests for wishlist and shopping cart modules."""

from backend.models.product import Product
from backend.tests.conftest import auth_headers


def test_wishlist_crud_and_duplicate_prevention(client, db_session, customer_user):
    p = Product(
        name="Wireless Charger",
        description="Fast Qi wireless charging pad",
        category="Accessories",
        price=1499,
        stock=6,
        is_active=True,
    )
    db_session.add(p)
    db_session.commit()
    db_session.refresh(p)

    headers = auth_headers(client, customer_user.email, "CustomerPass123")

    added = client.post("/api/wishlist/", headers=headers, json={"product_id": p.id})
    assert added.status_code == 201
    assert added.json()["product"]["name"] == "Wireless Charger"

    dup = client.post("/api/wishlist/", headers=headers, json={"product_id": p.id})
    assert dup.status_code == 409

    listed = client.get("/api/wishlist/", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    removed = client.delete(f"/api/wishlist/{p.id}", headers=headers)
    assert removed.status_code == 204
    assert client.get("/api/wishlist/", headers=headers).json() == []


def test_cart_stock_validation_and_totals(client, db_session, customer_user):
    p1 = Product(
        name="USB-C Hub",
        description="7-in-1 aluminum USB-C hub",
        category="Accessories",
        price=2000,
        stock=3,
        is_active=True,
    )
    p2 = Product(
        name="Out of Stock Mouse",
        description="Currently unavailable",
        category="Accessories",
        price=999,
        stock=0,
        is_active=True,
    )
    db_session.add_all([p1, p2])
    db_session.commit()
    db_session.refresh(p1)
    db_session.refresh(p2)

    headers = auth_headers(client, customer_user.email, "CustomerPass123")

    assert (
        client.post(
            "/api/cart/", headers=headers, json={"product_id": p2.id, "quantity": 1}
        ).status_code
        == 400
    )

    c1 = client.post(
        "/api/cart/", headers=headers, json={"product_id": p1.id, "quantity": 2}
    )
    assert c1.status_code == 201
    assert float(c1.json()["subtotal"]) == 4000.0
    assert c1.json()["total_items"] == 2

    # Exceeding available stock rejected
    over = client.post(
        "/api/cart/", headers=headers, json={"product_id": p1.id, "quantity": 2}
    )
    assert over.status_code == 400

    upd = client.put(
        f"/api/cart/{p1.id}", headers=headers, json={"quantity": 3}
    )
    assert upd.status_code == 200
    assert float(upd.json()["total"]) == 6000.0

    rem = client.delete(f"/api/cart/{p1.id}", headers=headers)
    assert rem.status_code == 200
    assert rem.json()["items"] == []

    # Add again and clear entire cart via service-backed endpoint
    assert (
        client.post(
            "/api/cart/", headers=headers, json={"product_id": p1.id, "quantity": 1}
        ).status_code
        == 201
    )
    cleared = client.delete("/api/cart/", headers=headers)
    assert cleared.status_code == 200
    assert cleared.json()["items"] == []
    assert cleared.json()["total_items"] == 0


def test_cart_cleans_inactive_items_and_surfaces_stock_warnings(
    client, db_session, customer_user
):
    active_p = Product(
        name="Limited Headset",
        description="Studio headset with limited stock",
        category="Audio",
        price=1500,
        stock=5,
        is_active=True,
    )
    discontinued_p = Product(
        name="Discontinued Cable",
        description="Soon to be deactivated",
        category="Accessories",
        price=300,
        stock=4,
        is_active=True,
    )
    db_session.add_all([active_p, discontinued_p])
    db_session.commit()
    db_session.refresh(active_p)
    db_session.refresh(discontinued_p)

    headers = auth_headers(client, customer_user.email, "CustomerPass123")
    assert (
        client.post(
            "/api/v1/cart/", headers=headers, json={"product_id": active_p.id, "quantity": 4}
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/cart/",
            headers=headers,
            json={"product_id": discontinued_p.id, "quantity": 1},
        ).status_code
        == 201
    )

    # Deactivate one product and reduce stock on the other
    discontinued_p.is_active = False
    active_p.stock = 2
    db_session.commit()

    cart_res = client.get("/api/v1/cart/", headers=headers)
    assert cart_res.status_code == 200
    data = cart_res.json()
    assert data["removed_inactive_count"] == 1
    assert data["has_stock_warnings"] is True
    assert len(data["items"]) == 1
    assert data["items"][0]["available_stock"] == 2
    assert "Only 2 unit(s) available" in data["items"][0]["stock_warning"]
    assert any("Removed 1 unavailable" in w for w in data["warnings"])
