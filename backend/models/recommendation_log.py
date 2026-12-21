"""Recommendation usage log ORM model for analytics."""

from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class RecommendationLog(Base):
    """Records recommendation API servings and strategies used."""

    __tablename__ = "recommendation_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    strategy: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    context_product_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    recommended_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    recommended_product_ids_json: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        nullable=False,
        index=True,
    )
