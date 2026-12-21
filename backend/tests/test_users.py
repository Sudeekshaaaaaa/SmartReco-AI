"""Tests for admin user-management authorization and operations."""

from backend.tests.conftest import auth_headers


def test_customer_cannot_access_user_management(client, customer_user):
    headers = auth_headers(client, customer_user.email, "CustomerPass123")
    res = client.get("/api/users/", headers=headers)
    assert res.status_code == 403


def test_admin_can_manage_users_but_not_self_demote_or_deactivate(
    client, admin_user, customer_user
):
    headers = auth_headers(client, admin_user.email, "AdminPass12345")

    listed = client.get("/api/users/", headers=headers)
    assert listed.status_code == 200
    emails = {u["email"] for u in listed.json()}
    assert {admin_user.email, customer_user.email} <= emails

    # Prevent self-deactivation / self-demotion
    self_deact = client.patch(
        f"/api/users/{admin_user.id}/status",
        headers=headers,
        json={"is_active": False},
    )
    assert self_deact.status_code == 400

    self_demote = client.patch(
        f"/api/users/{admin_user.id}/role",
        headers=headers,
        json={"role": "customer"},
    )
    assert self_demote.status_code == 400

    # Deactivate and promote customer
    deact = client.patch(
        f"/api/users/{customer_user.id}/status",
        headers=headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    promote = client.patch(
        f"/api/users/{customer_user.id}/role",
        headers=headers,
        json={"role": "admin"},
    )
    assert promote.status_code == 200
    assert promote.json()["role"] == "admin"


def test_admin_user_pagination_search_and_filtering(
    client, db_session, admin_user, customer_user
):
    from backend.core.security import hash_password
    from backend.models.user import User

    extra = User(
        full_name="Zoe Searchable",
        email="zoe.searchable@test.com",
        hashed_password=hash_password("Pass123456"),
        role="customer",
        is_active=False,
    )
    db_session.add(extra)
    db_session.commit()

    headers = auth_headers(client, admin_user.email, "AdminPass12345")

    page1 = client.get(
        "/api/v1/users/paginated",
        headers=headers,
        params={"page": 1, "page_size": 2},
    )
    assert page1.status_code == 200
    body = page1.json()
    assert body["total"] == 3
    assert body["total_pages"] == 2
    assert len(body["items"]) == 2

    searched = client.get(
        "/api/v1/users/paginated",
        headers=headers,
        params={"search": "zoe", "role": "customer", "is_active": "false"},
    )
    assert searched.status_code == 200
    assert searched.json()["total"] == 1
    assert searched.json()["items"][0]["email"] == "zoe.searchable@test.com"
