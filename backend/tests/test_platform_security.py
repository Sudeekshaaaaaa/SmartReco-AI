"""Tests for API versioning, DB health checks, structured logging, and security hardening."""

import json
import logging

from jose import jwt
import pytest
from sqlalchemy.exc import OperationalError

from backend.core.config import ACCESS_TOKEN_EXPIRE_MINUTES, ALGORITHM, SECRET_KEY, Settings
from backend.core.logging import JsonLogFormatter, reset_request_id, set_request_id
from backend.database.connection import get_db
from backend.main import app
from backend.models.product import Product
from backend.tests.conftest import auth_headers
from backend.utils.rate_limiter import write_rate_limiter


def test_health_check_and_security_headers(client):
    res = client.get("/health", headers={"X-Request-ID": "trace-abc-123"})
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"
    assert res.headers["X-Request-ID"] == "trace-abc-123"
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert res.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"

    # Versioned and legacy API health paths both succeed
    assert client.get("/api/v1/health").status_code == 200
    assert client.get("/api/health").status_code == 200

    # Unsafe X-Request-ID is sanitized/replaced
    bad_req = client.get("/health", headers={"X-Request-ID": "bad id with spaces!"})
    assert bad_req.headers["X-Request-ID"] != "bad id with spaces!"


def test_health_check_returns_503_on_database_error(client):
    class BrokenSession:
        def execute(self, *_args, **_kwargs):
            raise OperationalError("SELECT 1", {}, Exception("db down"))

    def _broken_db():
        yield BrokenSession()

    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _broken_db
    try:
        res = client.get("/api/v1/health")
        assert res.status_code == 503
        assert res.json()["status"] == "unhealthy"
        assert res.json()["database"] == "disconnected"
    finally:
        if previous is not None:
            app.dependency_overrides[get_db] = previous


def test_api_v1_compatibility_and_no_store_auth_headers(client, customer_user):
    login = client.post(
        "/api/v1/auth/login",
        json={"email": customer_user.email, "password": "CustomerPass123"},
    )
    assert login.status_code == 200
    assert login.headers.get("Cache-Control") == "no-store"
    token = login.json()["access_token"]

    me_v1 = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    me_legacy = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_v1.status_code == 200
    assert me_legacy.status_code == 200
    assert me_v1.json()["email"] == me_legacy.json()["email"]


def test_jwt_rejects_invalid_token_type_claim(client, customer_user):
    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)
    bad_token = jwt.encode(
        {
            "sub": str(customer_user.id),
            "role": "customer",
            "type": "refresh",
            "iat": now,
            "exp": now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {bad_token}"},
    )
    assert res.status_code == 401


def test_production_config_requires_strong_secret_key(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("SECRET_KEY", "short-weak-secret")
    with pytest.raises(RuntimeError, match="32 characters"):
        Settings()


def test_json_log_formatter_includes_request_id():
    formatter = JsonLogFormatter()
    token = set_request_id("req-999")
    try:
        record = logging.LogRecord(
            name="smartreco",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="Test structured log",
            args=(),
            exc_info=None,
        )
        record.request_id = "req-999"
        parsed = json.loads(formatter.format(record))
        assert parsed["request_id"] == "req-999"
        assert parsed["level"] == "INFO"
        assert parsed["message"] == "Test structured log"
    finally:
        reset_request_id(token)


def test_write_rate_limiter_enforced_on_interactions(client, db_session, customer_user):
    prod = Product(
        name="Rate Limit Test Item",
        description="Item for testing interaction write rate limits",
        category="Electronics",
        price=1200,
        stock=5,
        is_active=True,
    )
    db_session.add(prod)
    db_session.commit()
    db_session.refresh(prod)

    headers = auth_headers(client, customer_user.email, "CustomerPass123")
    original_max = write_rate_limiter.max_attempts
    write_rate_limiter.max_attempts = 2
    write_rate_limiter.reset()
    try:
        for _ in range(2):
            ok = client.post(
                "/api/v1/interactions/",
                headers=headers,
                json={"product_id": prod.id, "interaction_type": "view"},
            )
            assert ok.status_code == 201

        blocked = client.post(
            "/api/v1/interactions/",
            headers=headers,
            json={"product_id": prod.id, "interaction_type": "view"},
        )
        assert blocked.status_code == 429
    finally:
        write_rate_limiter.max_attempts = original_max
        write_rate_limiter.reset()


def test_database_check_constraints_enforced(db_session, customer_user):
    from sqlalchemy.exc import IntegrityError
    from backend.models.review import Review

    bad_product = Product(
        name="Negative Stock Item",
        description="Invalid negative stock",
        category="Electronics",
        price=100,
        stock=-1,
        is_active=True,
    )
    db_session.add(bad_product)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    good_product = Product(
        name="Valid Constraint Item",
        description="Valid product for review check constraint",
        category="Electronics",
        price=500,
        stock=5,
        is_active=True,
    )
    db_session.add(good_product)
    db_session.commit()
    db_session.refresh(good_product)

    bad_review = Review(
        user_id=customer_user.id,
        product_id=good_product.id,
        rating=9,
        comment="Out of range",
    )
    db_session.add(bad_review)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_alembic_migrations_upgrade_and_downgrade_0004(tmp_path):
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine, inspect

    temp_db = tmp_path / "alembic_test.db"
    cfg = Config("alembic.ini")
    db_url = f"sqlite:///{temp_db.as_posix()}"

    import os

    prev_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = db_url
    try:
        # Reload connection target via alembic sqlalchemy.url
        cfg.set_main_option("sqlalchemy.url", db_url)
        command.upgrade(cfg, "head")

        eng = create_engine(db_url)
        insp = inspect(eng)
        assert "ix_products_active_category" in {
            idx["name"] for idx in insp.get_indexes("products")
        }
        assert "ix_orders_user_created" in {
            idx["name"] for idx in insp.get_indexes("orders")
        }

        command.downgrade(cfg, "0003_add_commerce_and_ml_tables")
        insp_after = inspect(eng)
        assert "ix_products_active_category" not in {
            idx["name"] for idx in insp_after.get_indexes("products")
        }

        command.upgrade(cfg, "head")
        eng.dispose()
    finally:
        if prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db_url
