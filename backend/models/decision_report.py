"""Decision Twin report ORM model for saved purchase suitability evaluations."""

from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class DecisionReport(Base):
    """Persisted user-scoped SmartReco Decision Twin evaluation snapshot."""

    __tablename__ = "decision_reports"
    __table_args__ = (
        Index("ix_decision_reports_user_created", "user_id", "created_at"),
        CheckConstraint(
            "suitability_score >= 0 AND suitability_score <= 100",
            name="ck_decision_reports_score_range",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("products.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    replacement_product_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("products.id", ondelete="SET NULL"),
        nullable=True,
    )
    requirements_json: Mapped[str] = mapped_column(Text, nullable=False)
    report_json: Mapped[str] = mapped_column(Text, nullable=False)
    suitability_score: Mapped[float] = mapped_column(Float, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(32), nullable=False)
    outcome: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utc_now,
        nullable=False,
    )

    user = relationship("User")
    product = relationship("Product", foreign_keys=[product_id])
    replacement_product = relationship("Product", foreign_keys=[replacement_product_id])
