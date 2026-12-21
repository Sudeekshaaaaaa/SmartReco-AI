"""Tests for authentication, JWT validation, logout revocation, and rate limiting."""

from backend.api.routes.auth import auth_rate_limiter


def test_register_and_login_flow(client):
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "  Alice Johnson  ",
            "email": "Alice@Example.com",
            "password": "StrongPassword123",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["full_name"] == "Alice Johnson"
    assert data["email"] == "alice@example.com"
    assert data["role"] == "customer"
    assert data["is_active"] is True
    assert "hashed_password" not in data

    # Duplicate email rejected (case-insensitive)
    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alice Two",
            "email": "alice@example.com",
            "password": "StrongPassword123",
        },
    )
    assert dup.status_code == 409

    # Login succeeds and returns JWT
    login = client.post(
        "/api/auth/login",
        json={"email": "ALICE@example.com", "password": "StrongPassword123"},
    )
    assert login.status_code == 200
    login_data = login.json()
    assert login_data["token_type"] == "bearer"
    assert login_data["expires_in"] > 0
    assert "hashed_password" not in login_data["user"]

    headers = {"Authorization": f"Bearer {login_data['access_token']}"}
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"

    # Logout revokes current JWT
    out = client.post("/api/auth/logout", headers=headers)
    assert out.status_code == 200
    me_after = client.get("/api/auth/me", headers=headers)
    assert me_after.status_code == 401


def test_login_invalid_and_inactive_user(client, db_session, customer_user):
    bad = client.post(
        "/api/auth/login",
        json={"email": customer_user.email, "password": "WrongPassword"},
    )
    assert bad.status_code == 401

    customer_user.is_active = False
    db_session.commit()

    inactive_login = client.post(
        "/api/auth/login",
        json={"email": customer_user.email, "password": "CustomerPass123"},
    )
    assert inactive_login.status_code == 403


def test_auth_rate_limit_enforced(client):
    original_max = auth_rate_limiter.max_attempts
    auth_rate_limiter.max_attempts = 3
    auth_rate_limiter.reset()
    try:
        for _ in range(3):
            res = client.post(
                "/api/auth/login",
                json={"email": "nobody@example.com", "password": "bad"},
            )
            assert res.status_code == 401

        blocked = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "bad"},
        )
        assert blocked.status_code == 429
    finally:
        auth_rate_limiter.max_attempts = original_max
        auth_rate_limiter.reset()
