"""Enterprise e-commerce tests: checkout, idempotency, COD, online payment security,
order lifecycle transitions, reorder, customer profile, and revenue analytics."""

import hashlib
import hmac
import json

from backend.core.config import settings
from backend.models.product import Product
from backend.tests.conftest import auth_headers


def _create_sample_product(db_session, *, name="Pro Wireless Mouse", price=1200, stock=5, discount=10):
    prod = Product(
        name=name,
        brand="LogiTech",
        description="Ergonomic wireless mouse for productivity",
        category="Peripherals",
        price=price,
        discount_percentage=discount,
        image_url="https://example.com/mouse.jpg",
        stock=stock,
        is_active=True,
    )
    db_session.add(prod)
    db_session.commit()
    db_session.refresh(prod)
    return prod


def test_checkout_idempotency_snapshots_shipping_and_cod_workflow(
    client, db_session, customer_user, admin_user
):
    low_price_item = _create_sample_product(
        db_session, name="USB-C Braided Cable", price=400, stock=4, discount=20
    )

    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")

    assert (
        client.post(
            "/api/v1/cart/",
            headers=cust_hdrs,
            json={"product_id": low_price_item.id, "quantity": 2},
        ).status_code
        == 201
    )

    # Cart subtotal = 800 (< 999 threshold -> shipping 79, total 879)
    cart_data = client.get("/api/v1/cart/", headers=cust_hdrs).json()
    assert float(cart_data["subtotal"]) == 800.0
    assert float(cart_data["shipping_charge"]) == 79.0
    assert float(cart_data["total"]) == 879.0
    assert float(cart_data["discount_savings"]) == 200.0

    # Place COD order with idempotency key and structured shipping details
    payload = {
        "recipient_name": "Test Customer",
        "recipient_phone": "9876543210",
        "recipient_email": customer_user.email,
        "address_line1": "42 Residency Road",
        "city": "Bengaluru",
        "state": "Karnataka",
        "postal_code": "560001",
        "country": "India",
        "payment_method": "cod",
        "idempotency_key": "chk-idem-001",
        "notes": "Call before delivery",
    }
    first_res = client.post("/api/v1/orders/", headers=cust_hdrs, json=payload)
    assert first_res.status_code == 201
    order = first_res.json()
    assert order["order_number"].startswith("SR-")
    assert float(order["subtotal_amount"]) == 800.0
    assert float(order["shipping_charge"]) == 79.0
    assert float(order["total_amount"]) == 879.0
    assert float(order["discount_amount"]) == 200.0
    assert order["payment_method"] == "cod"
    assert order["payment_status"] == "pending"
    assert order["items"][0]["product_brand_snapshot"] == "LogiTech"
    assert order["items"][0]["product_image_snapshot"] == "https://example.com/mouse.jpg"
    assert len(order["status_history"]) == 1
    assert order["status_history"][0]["to_status"] == "pending"

    # Repeat submission with identical idempotency key returns the same order without double stock deduction
    dup_res = client.post("/api/v1/orders/", headers=cust_hdrs, json=payload)
    assert dup_res.status_code == 201
    assert dup_res.json()["id"] == order["id"]
    assert client.get(f"/api/v1/products/{low_price_item.id}").json()["stock"] == 2

    # Admin progresses order: pending -> confirmed -> processing -> shipped -> delivered
    for next_status in ("confirmed", "processing", "shipped", "delivered"):
        upd = client.patch(
            f"/api/v1/orders/{order['id']}/status",
            headers=admin_hdrs,
            json={"status": next_status},
        )
        assert upd.status_code == 200
        assert upd.json()["status"] == next_status

    # Invalid backward transition rejected (delivered -> pending)
    invalid = client.patch(
        f"/api/v1/orders/{order['id']}/status",
        headers=admin_hdrs,
        json={"status": "pending"},
    )
    assert invalid.status_code == 400

    # Analytics distinguishes pending COD vs paid revenue before collection
    before_collect = client.get("/api/v1/analytics/overview", headers=admin_hdrs).json()
    assert before_collect["paid_revenue"] == 0.0
    assert before_collect["pending_cod_amount"] == 879.0
    assert before_collect["delivered_orders"] == 1
    assert before_collect["best_selling_products"][0]["units_sold"] == 2
    assert before_collect["category_sales"][0]["category"] == "Peripherals"

    # Admin marks COD payment collected
    paid_res = client.patch(
        f"/api/v1/orders/{order['id']}/payment",
        headers=admin_hdrs,
        json={"payment_status": "completed", "note": "Cash collected by courier"},
    )
    assert paid_res.status_code == 200
    assert paid_res.json()["payment_status"] == "completed"
    assert paid_res.json()["payment"]["status"] == "completed"

    after_collect = client.get("/api/v1/analytics/overview", headers=admin_hdrs).json()
    assert after_collect["paid_revenue"] == 879.0
    assert after_collect["pending_cod_amount"] == 0.0


def test_stock_validation_prevents_overselling_and_inactive_purchase(
    client, db_session, customer_user
):
    prod = _create_sample_product(db_session, name="Limited Edition SSD", price=5000, stock=2)
    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")

    # Exceeding stock fails cleanly without modifying stock
    res = client.post(
        "/api/v1/orders/",
        headers=cust_hdrs,
        json={"items": [{"product_id": prod.id, "quantity": 3}], "payment_method": "cod"},
    )
    assert res.status_code == 400
    assert client.get(f"/api/v1/products/{prod.id}").json()["stock"] == 2

    # Inactive product cannot be purchased
    prod.is_active = False
    db_session.commit()
    inactive_res = client.post(
        "/api/v1/orders/",
        headers=cust_hdrs,
        json={"items": [{"product_id": prod.id, "quantity": 1}], "payment_method": "cod"},
    )
    assert inactive_res.status_code == 404


def test_customer_order_isolation_and_reorder(
    client, db_session, customer_user, admin_user
):
    prod = _create_sample_product(db_session, name="Mechanical NumPad", price=1500, stock=6)
    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")
    admin_hdrs = auth_headers(client, admin_user.email, "AdminPass12345")

    order = client.post(
        "/api/v1/orders/",
        headers=cust_hdrs,
        json={"items": [{"product_id": prod.id, "quantity": 2}], "payment_method": "cod"},
    ).json()

    # Another customer cannot view or cancel someone else's order
    client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Other Shopper",
            "email": "other@test.com",
            "password": "OtherUser1234",
        },
    )
    other_hdrs = auth_headers(client, "other@test.com", "OtherUser1234")
    assert client.get(f"/api/v1/orders/{order['id']}", headers=other_hdrs).status_code == 403
    assert (
        client.patch(
            f"/api/v1/orders/{order['id']}/status",
            headers=other_hdrs,
            json={"status": "cancelled"},
        ).status_code
        == 403
    )

    # Admin can filter orders by order_number
    filtered = client.get(
        "/api/v1/orders/admin/all",
        headers=admin_hdrs,
        params={"search": order["order_number"]},
    )
    assert filtered.status_code == 200
    assert len(filtered.json()) == 1

    # Reorder puts items back into customer's cart
    reorder = client.post(f"/api/v1/orders/{order['id']}/reorder", headers=cust_hdrs)
    assert reorder.status_code == 200
    assert reorder.json()["added_count"] == 1
    assert reorder.json()["cart"]["total_items"] == 2


def test_online_payment_config_and_hmac_verification(
    client, db_session, customer_user, monkeypatch
):
    prod = _create_sample_product(db_session, name="Studio Mic", price=3000, stock=5)
    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")

    # Unconfigured by default: reports false and blocks fake online checkout
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", None)
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", None)
    cfg = client.get("/api/v1/payments/config").json()
    assert cfg["cod_enabled"] is True
    assert cfg["online_payment_configured"] is False

    blocked = client.post(
        "/api/v1/orders/",
        headers=cust_hdrs,
        json={"items": [{"product_id": prod.id, "quantity": 1}], "payment_method": "online"},
    )
    assert blocked.status_code == 503

    # Configure sandbox credentials & mock remote Razorpay order creation
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_smartreco123")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "sandbox_secret_key_456")
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "webhook_secret_789")
    monkeypatch.setattr(
        "backend.services.payment_service._create_razorpay_order_remote",
        lambda **_kwargs: {"id": "order_rzp_test_001", "status": "created"},
    )

    cfg_ok = client.get("/api/v1/payments/config").json()
    assert cfg_ok["online_payment_configured"] is True
    assert cfg_ok["mode"] == "sandbox"
    assert "sandbox_secret_key_456" not in json.dumps(cfg_ok)
    assert "webhook_secret_789" not in json.dumps(cfg_ok)

    init_res = client.post(
        "/api/v1/payments/online/initiate",
        headers=cust_hdrs,
        json={"items": [{"product_id": prod.id, "quantity": 1}], "payment_method": "online"},
    )
    assert init_res.status_code == 201
    init_data = init_res.json()
    assert "sandbox_secret_key_456" not in json.dumps(init_data)
    order_id = init_data["order"]["id"]
    gw_order_id = init_data["gateway_order_id"]
    assert gw_order_id == "order_rzp_test_001"
    assert init_data["amount_paise"] == 300000
    assert init_data["order"]["payment_status"] == "pending"

    # Unpaid online order must NOT record a purchase interaction yet
    assert (
        client.get(
            "/api/v1/interactions/",
            headers=cust_hdrs,
            params={"interaction_type": "purchase"},
        ).json()
        == []
    )

    # Customer dismissal / failure before verification records failure cleanly
    fail_res = client.post(
        "/api/v1/payments/online/fail",
        headers=cust_hdrs,
        json={
            "order_id": order_id,
            "error_code": "BAD_REQUEST_ERROR",
            "error_description": "Payment declined by test bank",
            "cancelled_by_user": False,
            "cancel_order": False,
        },
    )
    assert fail_res.status_code == 200
    assert fail_res.json()["payment_status"] == "failed"

    # Retry retrieves the existing gateway_order_id cleanly
    retry_res = client.post(f"/api/v1/payments/online/retry/{order_id}", headers=cust_hdrs)
    assert retry_res.status_code == 200
    assert retry_res.json()["gateway_order_id"] == gw_order_id

    # Reject forged/unverified signature
    forged = client.post(
        "/api/v1/payments/online/verify",
        headers=cust_hdrs,
        json={
            "order_id": order_id,
            "gateway_order_id": gw_order_id,
            "gateway_payment_id": "pay_test_999",
            "gateway_signature": "forged_signature_value",
        },
    )
    assert forged.status_code == 400

    # Valid HMAC-SHA256 signature succeeds & confirms order
    gw_payment_id = "pay_test_valid_001"
    valid_sig = hmac.new(
        b"sandbox_secret_key_456",
        f"{gw_order_id}|{gw_payment_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    verified = client.post(
        "/api/v1/payments/online/verify",
        headers=cust_hdrs,
        json={
            "order_id": order_id,
            "gateway_order_id": gw_order_id,
            "gateway_payment_id": gw_payment_id,
            "gateway_signature": valid_sig,
        },
    )
    assert verified.status_code == 200
    assert verified.json()["payment_status"] == "completed"
    assert verified.json()["status"] == "confirmed"
    assert verified.json()["payment"]["signature_verified"] is True

    # Verified payment records genuine purchase interaction for recommendation engine
    purchases = client.get(
        "/api/v1/interactions/",
        headers=cust_hdrs,
        params={"interaction_type": "purchase"},
    ).json()
    assert len(purchases) == 1

    # Duplicate callback with different payment_id is rejected
    dup_diff = client.post(
        "/api/v1/payments/online/verify",
        headers=cust_hdrs,
        json={
            "order_id": order_id,
            "gateway_order_id": gw_order_id,
            "gateway_payment_id": "pay_test_other_002",
            "gateway_signature": valid_sig,
        },
    )
    assert dup_diff.status_code == 400

    # Webhook idempotency: repeated webhook is cleanly reported already_processed
    wh_body = json.dumps(
        {
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": gw_payment_id,
                        "order_id": gw_order_id,
                        "amount": 300000,
                    }
                }
            },
        }
    ).encode("utf-8")
    wh_sig = hmac.new(b"webhook_secret_789", wh_body, hashlib.sha256).hexdigest()
    wh_res = client.post(
        "/api/v1/payments/webhook",
        content=wh_body,
        headers={"X-Razorpay-Signature": wh_sig},
    )
    assert wh_res.status_code == 200
    assert wh_res.json()["status"] == "already_processed"

    # Cancellation of another unpaid online order restores stock immediately
    monkeypatch.setattr(
        "backend.services.payment_service._create_razorpay_order_remote",
        lambda **_kwargs: {"id": "order_rzp_test_002", "status": "created"},
    )
    second_init = client.post(
        "/api/v1/payments/online/initiate",
        headers=cust_hdrs,
        json={"items": [{"product_id": prod.id, "quantity": 2}], "payment_method": "online"},
    ).json()
    assert client.get(f"/api/v1/products/{prod.id}").json()["stock"] == 2
    cancel_unpaid = client.post(
        "/api/v1/payments/online/fail",
        headers=cust_hdrs,
        json={
            "order_id": second_init["order"]["id"],
            "reason": "Customer cancelled checkout",
            "cancelled_by_user": True,
            "cancel_order": True,
        },
    )
    assert cancel_unpaid.status_code == 200
    assert cancel_unpaid.json()["status"] == "cancelled"
    assert client.get(f"/api/v1/products/{prod.id}").json()["stock"] == 4


def test_customer_profile_update(client, customer_user):
    cust_hdrs = auth_headers(client, customer_user.email, "CustomerPass123")
    upd = client.put(
        "/api/v1/auth/me",
        headers=cust_hdrs,
        json={
            "full_name": "Updated Customer",
            "phone": "9988776655",
            "default_address_line1": "100 Indiranagar",
            "default_city": "Bengaluru",
            "default_state": "Karnataka",
            "default_postal_code": "560038",
        },
    )
    assert upd.status_code == 200
    body = upd.json()
    assert body["full_name"] == "Updated Customer"
    assert body["phone"] == "9988776655"
    assert body["default_city"] == "Bengaluru"
