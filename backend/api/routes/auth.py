"""Authentication REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.core.dependencies import get_current_token_payload, get_current_user
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.auth import (
    LogoutResponse,
    TokenResponse,
    UserCreate,
    UserLogin,
    UserProfileUpdate,
    UserResponse,
)
from backend.services.auth_service import (
    AuthenticationError,
    DuplicateEmailError,
    InactiveAccountError,
    login_user,
    logout_token,
    register_user,
)
from backend.utils.rate_limiter import SlidingWindowRateLimiter, rate_limit_dependency

router = APIRouter(prefix="/auth", tags=["Authentication"])

auth_rate_limiter = SlidingWindowRateLimiter(
    max_attempts=settings.AUTH_RATE_LIMIT_MAX_ATTEMPTS,
    window_seconds=settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency(auth_rate_limiter, "register"))],
)
def register(data: UserCreate, db: Session = Depends(get_db)):
    """Register a new customer account."""
    try:
        return register_user(data, db)
    except DuplicateEmailError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit_dependency(auth_rate_limiter, "login"))],
)
def login(data: UserLogin, db: Session = Depends(get_db)):
    """Authenticate credentials and return a JWT access token."""
    try:
        return login_user(data, db)
    except InactiveAccountError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(error),
        ) from error
    except AuthenticationError as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(error),
        ) from error


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Return the currently authenticated user's profile."""
    return current_user


@router.put("/me", response_model=UserResponse)
@router.patch("/me", response_model=UserResponse)
def update_me(
    data: UserProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update the authenticated user's profile and default shipping address."""
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/logout", response_model=LogoutResponse)
def logout(
    _current_user: User = Depends(get_current_user),
    payload: dict = Depends(get_current_token_payload),
):
    """Revoke the current access token."""
    logout_token(payload)
    return {"message": "Signed out successfully."}
