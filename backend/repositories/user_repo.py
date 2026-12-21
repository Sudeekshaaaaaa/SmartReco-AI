"""User data-access repository."""

import math

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from backend.models.user import User


def get_user_by_id(db: Session, user_id: int) -> User | None:
    """Fetch a user by primary key."""
    return db.get(User, user_id)


def get_user_by_email(db: Session, email: str) -> User | None:
    """Fetch a user by canonical lowercase email."""
    return db.scalar(select(User).where(User.email == email))


def list_users(db: Session) -> list[User]:
    """Return all users ordered newest-first."""
    return list(db.scalars(select(User).order_by(User.id.desc())).all())


def query_users(
    db: Session,
    *,
    search: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[User], int, int]:
    """Filter, search, and paginate users for administrator management."""
    stmt = select(User)

    if role and role.lower() != "all":
        stmt = stmt.where(User.role == role.lower())

    if is_active is not None:
        stmt = stmt.where(User.is_active.is_(is_active))

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
            )
        )

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

    offset = (page - 1) * page_size
    items = list(
        db.scalars(stmt.order_by(User.id.desc()).offset(offset).limit(page_size)).all()
    )
    return items, total, total_pages


def create_user(
    db: Session,
    *,
    full_name: str,
    email: str,
    hashed_password: str,
    role: str = "customer",
    is_active: bool = True,
) -> User:
    """Persist a new user record."""
    user = User(
        full_name=full_name,
        email=email,
        hashed_password=hashed_password,
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def save_user(db: Session, user: User) -> User:
    """Commit updates to an existing user record."""
    db.commit()
    db.refresh(user)
    return user
