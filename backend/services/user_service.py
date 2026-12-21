"""Administrator user-management business logic."""

from sqlalchemy.orm import Session

from backend.models.user import User
from backend.repositories import user_repo


def list_all_users(
    db: Session,
    *,
    search: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    page: int = 1,
    page_size: int = 50,
) -> list[User]:
    """Return filtered/paginated users for admin review."""
    if search is None and role is None and is_active is None and page == 1 and page_size >= 50:
        users = user_repo.list_users(db)
        if len(users) <= page_size:
            return users
    items, _total, _total_pages = user_repo.query_users(
        db,
        search=search,
        role=role,
        is_active=is_active,
        page=page,
        page_size=page_size,
    )
    return items


def list_users_paginated(
    db: Session,
    *,
    search: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """Return paginated users envelope with total counts."""
    items, total, total_pages = user_repo.query_users(
        db,
        search=search,
        role=role,
        is_active=is_active,
        page=page,
        page_size=page_size,
    )
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def update_user_status(
    db: Session,
    *,
    user_id: int,
    is_active: bool,
    acting_admin: User,
) -> User:
    """Activate or deactivate a target user account."""
    user = user_repo.get_user_by_id(db, user_id)
    if user is None:
        raise LookupError("User not found")

    if user.id == acting_admin.id and not is_active:
        raise ValueError("You cannot deactivate your own account")

    user.is_active = is_active
    return user_repo.save_user(db, user)


def update_user_role(
    db: Session,
    *,
    user_id: int,
    role: str,
    acting_admin: User,
) -> User:
    """Update a target user's role."""
    user = user_repo.get_user_by_id(db, user_id)
    if user is None:
        raise LookupError("User not found")

    if user.id == acting_admin.id and role != "admin":
        raise ValueError("You cannot remove your own admin role")

    user.role = role
    return user_repo.save_user(db, user)
