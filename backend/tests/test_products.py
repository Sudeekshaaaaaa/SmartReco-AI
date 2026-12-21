"""Tests for product CRUD, search, filtering, sorting, pagination, and reactivation."""

from backend.tests.conftest import auth_headers


def test_product_crud_and_soft_delete_lifecycle(client, admin_user, customer_user):
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")
    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")

    # Customer cannot create products
    forbidden = client.post(
        "/api/products/",
        headers=cust_hdrs,
        json={
            "name": "Blocked Gadget",
            "description": "Should not be created by customer",
            "category": "Electronics",
            "price": 999.0,
            "stock": 5,
        },
    )
    assert forbidden.status_code == 403

    # Admin creates product; invalid image_url scheme rejected
    bad_url = client.post(
        "/api/products/",
        headers=admin_hdrs,
        json={
            "name": "Unsafe Image Item",
            "description": "Testing URL validation",
            "category": "Electronics",
            "price": 499.0,
            "image_url": "javascript:alert(1)",
            "stock": 5,
        },
    )
    assert bad_url.status_code == 422

    created = client.post(
        "/api/products/",
        headers=admin_hdrs,
        json={
            "name": "Noise Cancelling Earbuds",
            "description": "True wireless earbuds with active noise cancellation",
            "category": "Audio",
            "price": 2999.0,
            "image_url": "https://example.com/earbuds.jpg",
            "stock": 12,
        },
    )
    assert created.status_code == 201
    pid = created.json()["id"]

    # Duplicate product name prevented
    dup = client.post(
        "/api/products/",
        headers=admin_hdrs,
        json={
            "name": "noise cancelling earbuds",
            "description": "Duplicate attempt",
            "category": "Audio",
            "price": 1999.0,
            "stock": 2,
        },
    )
    assert dup.status_code == 409

    # Partial update works cleanly
    updated = client.put(
        f"/api/products/{pid}",
        headers=admin_hdrs,
        json={"price": 2499.0, "stock": 8},
    )
    assert updated.status_code == 200
    assert float(updated.json()["price"]) == 2499.0
    assert updated.json()["stock"] == 8

    # Soft delete hides from customer catalog, still visible in admin/all
    deleted = client.delete(f"/api/products/{pid}", headers=admin_hdrs)
    assert deleted.status_code == 200
    assert deleted.json()["is_active"] is False

    assert client.get(f"/api/products/{pid}").status_code == 404
    admin_all = client.get("/api/products/admin/all", headers=admin_hdrs)
    assert admin_all.status_code == 200
    assert any(p["id"] == pid for p in admin_all.json()["items"])

    # Reactivate restores product
    restored = client.patch(f"/api/products/{pid}/reactivate", headers=admin_hdrs)
    assert restored.status_code == 200
    assert restored.json()["is_active"] is True
    assert client.get(f"/api/products/{pid}").status_code == 200


def test_product_search_filter_sort_and_pagination(client, admin_user):
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")
    samples = [
        ("Alpha Mouse", "Wireless ergonomic mouse", "Accessories", 799, 10),
        ("Beta Keyboard", "Mechanical RGB keyboard", "Accessories", 3499, 0),
        ("Gamma Monitor", "27 inch 4K IPS display", "Monitors", 24999, 4),
    ]
    for name, desc, cat, price, stock in samples:
        res = client.post(
            "/api/products/",
            headers=admin_hdrs,
            json={
                "name": name,
                "description": desc,
                "category": cat,
                "price": price,
                "stock": stock,
            },
        )
        assert res.status_code == 201

    cat_res = client.get(
        "/api/products/catalog",
        params={"category": "Accessories", "sort_by": "price_desc", "page": 1, "page_size": 1},
    )
    assert cat_res.status_code == 200
    payload = cat_res.json()
    assert payload["total"] == 2
    assert payload["total_pages"] == 2
    assert payload["items"][0]["name"] == "Beta Keyboard"
    assert set(payload["categories"]) == {"Accessories", "Monitors"}

    search_res = client.get("/api/products/catalog", params={"search": "4K", "in_stock_only": True})
    assert search_res.status_code == 200
    assert [p["name"] for p in search_res.json()["items"]] == ["Gamma Monitor"]


def test_product_brand_discount_and_seed_idempotency(client, db_session, admin_user):
    from backend.models.product import Product
    from scripts.catalog_data import CATALOG_PRODUCTS
    from scripts.seed_catalog import seed_products

    # Existing custom product must not be overwritten by seeding
    existing = Product(
        name=CATALOG_PRODUCTS[0]["name"],
        brand="CustomKeepBrand",
        description="Existing admin-edited product preserved across seed runs.",
        category="Electronics",
        price=9999,
        discount_percentage=5,
        stock=3,
        image_url="https://example.com/custom.jpg",
        is_active=True,
    )
    db_session.add(existing)
    db_session.commit()

    first = seed_products(db_session)
    assert first["total_products"] >= 100
    assert first["inserted"] == len(CATALOG_PRODUCTS) - 1
    assert first["skipped"] == 1

    # Verify existing product was NOT overwritten
    db_session.refresh(existing)
    assert existing.brand == "CustomKeepBrand"
    assert float(existing.price) == 9999.0

    # Second seed run must be completely idempotent
    second = seed_products(db_session)
    assert second["inserted"] == 0
    assert second["skipped"] == len(CATALOG_PRODUCTS)
    assert second["total_products"] == first["total_products"]

    # Search by brand and paginate across 100+ products
    brand_res = client.get("/api/v1/products/catalog", params={"search": "KinetixSport", "page_size": 12})
    assert brand_res.status_code == 200
    assert brand_res.json()["total"] >= 8
    assert all(p.get("brand") == "KinetixSport" for p in brand_res.json()["items"])

    page2 = client.get("/api/v1/products/catalog", params={"page": 2, "page_size": 12})
    assert page2.status_code == 200
    assert len(page2.json()["items"]) == 12
    assert page2.json()["total_pages"] >= 9

    # Reject out-of-range discount percentage (> 90)
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")
    bad_disc = client.post(
        "/api/v1/products/",
        headers=admin_hdrs,
        json={
            "name": "Invalid Discount Item",
            "brand": "TestBrand",
            "description": "Should fail discount check",
            "category": "Electronics",
            "price": 1000,
            "discount_percentage": 95,
            "stock": 5,
        },
    )
    assert bad_disc.status_code == 422
