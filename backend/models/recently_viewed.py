"""Recently viewed products ORM model for customer browsing history."""

from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class RecentlyViewedProduct(Base):
    """Deduplicated chronological browsing history per customer and product."""

    __tablename__ = "recently_viewed_products"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "product_id",
            name="uq_recently_viewed_user_product",
        ),
        Index(
            "ix_recently_viewed_user_last",
            "user_id",
            "last_viewed_at",
        ),
        CheckConstraint(
            "view_count >= 1",
            name="ck_recently_viewed_count_positive",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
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
    view_count: Mapped[int] = mapped_column(
        Integer,
        default=1,
        server_default="1",
        nullable=False,
    )
    first_viewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        nullable=False,
    )
    last_viewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        nullable=False,
    )

    user = relationship("User")
    product = relationship("Product")
