"""User-product interaction ORM model."""

from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Interaction(Base):
    """Customer interaction event used for analytics and collaborative filtering."""

    __tablename__ = "interactions"
    __table_args__ = (
        Index(
            "ix_interactions_user_product_type",
            "user_id",
            "product_id",
            "interaction_type",
        ),
        Index("ix_interactions_created_at", "created_at"),
        CheckConstraint(
            "rating IS NULL OR (rating >= 1 AND rating <= 5)",
            name="ck_interactions_rating_range",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    interaction_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        index=True,
    )
    rating: Mapped[float | None] = mapped_column(
        Numeric(3, 2),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        nullable=False,
    )

    user = relationship("User", back_populates="interactions")
    product = relationship("Product", back_populates="interactions")
