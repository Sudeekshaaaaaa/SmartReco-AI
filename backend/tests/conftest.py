"""Pytest fixtures providing an isolated SQLite database per test."""

import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

# Ensure test runs use deterministic local settings without mutating smartreco.db
os.environ["ENVIRONMENT"] = "test"
os.environ["SECRET_KEY"] = "test-secret-key-for-smartreco-pytest-suite"
os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from backend.api.routes.auth import auth_rate_limiter
from backend.core.security import hash_password, token_blocklist
from backend.database.base import Base
from backend.database.connection import get_db
from backend.main import app
from backend.models.user import User
from backend.utils.rate_limiter import write_rate_limiter


@pytest.fixture()
def db_session(tmp_path) -> Generator[Session, None, None]:
    """Create a fresh SQLite database file with foreign keys enabled per test."""
    db_file = tmp_path / "test_smartreco.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """FastAPI TestClient wired to the isolated test database session."""
    auth_rate_limiter.reset()
    auth_rate_limiter.enabled = True
    write_rate_limiter.reset()
    write_rate_limiter.enabled = True
    token_blocklist.clear()

    def _override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def customer_user(db_session: Session) -> User:
    """Create and return an active customer user."""
    user = User(
        full_name="Test Customer",
        email="customer@test.com",
        hashed_password=hash_password("CustomerPass123"),
        role="customer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def admin_user(db_session: Session) -> User:
    """Create and return an active admin user."""
    user = User(
        full_name="Test Admin",
        email="admin@test.com",
        hashed_password=hash_password("AdminPass12345"),
        role="admin",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def auth_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    """Log in and return Authorization header dict."""
    res = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert res.status_code == 200, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
