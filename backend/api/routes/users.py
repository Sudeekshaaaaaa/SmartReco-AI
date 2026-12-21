"""Administrator user-management REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.core.dependencies import require_admin
from backend.database.connection import get_db
from backend.models.user import User
from backend.schemas.user import (
    UserAdminResponse,
    UserListResponse,
    UserRoleResponse,
    UserRoleUpdate,
    UserStatusResponse,
    UserStatusUpdate,
)
from backend.services.user_service import (
    list_all_users,
    list_users_paginated,
    update_user_role,
    update_user_status,
)

router = APIRouter(prefix="/users", tags=["User Management"])


@router.get("/", response_model=list[UserAdminResponse])
def list_users(
    search: str | None = Query(default=None, max_length=200),
    role: str | None = Query(default=None, pattern="^(all|admin|customer)$"),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _current_admin: User = Depends(require_admin),
):
    """List registered accounts with optional search, filter, and pagination (admin only)."""
    return list_all_users(
        db,
        search=search,
        role=role,
        is_active=is_active,
        page=page,
        page_size=page_size,
    )


@router.get("/paginated", response_model=UserListResponse)
def list_users_page(
    search: str | None = Query(default=None, max_length=200),
    role: str | None = Query(default=None, pattern="^(all|admin|customer)$"),
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db),
    _current_admin: User = Depends(require_admin),
):
    """Return paginated users with total counts and search/filter support (admin only)."""
    return list_users_paginated(
        db,
        search=search,
        role=role,
        is_active=is_active,
        page=page,
        page_size=page_size,
    )


@router.patch("/{user_id}/status", response_model=UserStatusResponse)
def patch_user_status(
    user_id: int,
    data: UserStatusUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    """Activate or deactivate a user account (admin only)."""
    try:
        user = update_user_status(
            db,
            user_id=user_id,
            is_active=data.is_active,
            acting_admin=current_admin,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error

    return {
        "message": "User status updated successfully",
        "id": user.id,
        "is_active": user.is_active,
    }


@router.patch("/{user_id}/role", response_model=UserRoleResponse)
def patch_user_role(
    user_id: int,
    data: UserRoleUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    """Change a user's role between customer and admin (admin only)."""
    try:
        user = update_user_role(
            db,
            user_id=user_id,
            role=data.role,
            acting_admin=current_admin,
        )
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error

    return {
        "message": "User role updated successfully",
        "id": user.id,
        "role": user.role,
    }
