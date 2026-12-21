"""Authentication business logic."""

from sqlalchemy.orm import Session

from backend.core.config import ACCESS_TOKEN_EXPIRE_MINUTES
from backend.core.security import (
    create_access_token,
    hash_password,
    token_blocklist,
    verify_password,
)
from backend.repositories import user_repo
from backend.schemas.auth import UserCreate, UserLogin
from backend.utils.validators import normalize_email


class DuplicateEmailError(ValueError):
    """Raised when registering with an email that already exists."""


class AuthenticationError(ValueError):
    """Raised on invalid credentials."""


class InactiveAccountError(PermissionError):
    """Raised when an inactive user attempts to sign in."""


def register_user(data: UserCreate, db: Session):
    """Register a new customer account with unique lowercase email."""
    email = normalize_email(str(data.email))
    if user_repo.get_user_by_email(db, email) is not None:
        raise DuplicateEmailError("An account with this email already exists.")

    if not data.password.strip():
        raise ValueError("Password cannot be blank.")

    return user_repo.create_user(
        db,
        full_name=data.full_name.strip(),
        email=email,
        hashed_password=hash_password(data.password),
        role="customer",
        is_active=True,
    )


def login_user(data: UserLogin, db: Session) -> dict:
    """Authenticate a user and issue a signed JWT access token."""
    email = normalize_email(str(data.email))
    user = user_repo.get_user_by_email(db, email)

    if not user or not verify_password(data.password, user.hashed_password):
        raise AuthenticationError("Invalid email or password.")

    if not user.is_active:
        raise InactiveAccountError("Your account is inactive.")

    token = create_access_token(user.id, user.role)
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": user,
    }


def logout_token(payload: dict) -> None:
    """Revoke the current JWT access token until its expiration."""
    jti = payload.get("jti")
    exp = payload.get("exp")
    if jti and exp:
        token_blocklist.revoke(jti, float(exp))
