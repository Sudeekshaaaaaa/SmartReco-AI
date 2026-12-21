"""User ORM model."""

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """Registered customer or administrator account."""

    __tablename__ = "users"
    __table_args__ = (Index("ix_users_role_active", "role", "is_active"),)

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )
    full_name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False,
    )
    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    role: Mapped[str] = mapped_column(
        String(30),
        default="customer",
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    phone: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True,
    )
    default_address_line1: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )
    default_address_line2: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )
    default_city: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )
    default_state: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )
    default_postal_code: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True,
    )
    default_country: Mapped[str | None] = mapped_column(
        String(80),
        default="India",
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        nullable=False,
    )
    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        onupdate=_utc_now,
        nullable=True,
    )

    interactions = relationship(
        "Interaction",
        back_populates="user",
        cascade="all, delete-orphan",
    )
