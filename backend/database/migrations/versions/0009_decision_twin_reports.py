"""Add decision_reports table for SmartReco Decision Twin evaluations.

Revision ID: 0009_decision_twin_reports
Revises: 0008_recommendation_exposure_logging
Create Date: 2026-12-19
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009_decision_twin_reports"
down_revision: Union[str, Sequence[str], None] = (
    "0008_recommendation_exposure_logging"
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _existing_tables(inspector) -> set[str]:
    return set(inspector.get_table_names())


def _existing_indexes(inspector, table_name: str) -> set[str]:
    return {idx["name"] for idx in inspector.get_indexes(table_name)}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = _existing_tables(inspector)

    if "decision_reports" not in tables:
        op.create_table(
            "decision_reports",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "user_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "product_id",
                sa.Integer(),
                sa.ForeignKey("products.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "replacement_product_id",
                sa.Integer(),
                sa.ForeignKey("products.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("requirements_json", sa.Text(), nullable=False),
            sa.Column("report_json", sa.Text(), nullable=False),
            sa.Column("suitability_score", sa.Float(), nullable=False),
            sa.Column("risk_level", sa.String(length=32), nullable=False),
            sa.Column("outcome", sa.String(length=64), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            ),
            sa.CheckConstraint(
                "suitability_score >= 0 AND suitability_score <= 100",
                name="ck_decision_reports_score_range",
            ),
        )

    indexes = _existing_indexes(inspector, "decision_reports")
    if "ix_decision_reports_id" not in indexes:
        op.create_index("ix_decision_reports_id", "decision_reports", ["id"])
    if "ix_decision_reports_user_id" not in indexes:
        op.create_index(
            "ix_decision_reports_user_id", "decision_reports", ["user_id"]
        )
    if "ix_decision_reports_product_id" not in indexes:
        op.create_index(
            "ix_decision_reports_product_id", "decision_reports", ["product_id"]
        )
    if "ix_decision_reports_user_created" not in indexes:
        op.create_index(
            "ix_decision_reports_user_created",
            "decision_reports",
            ["user_id", "created_at"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = _existing_tables(inspector)

    if "decision_reports" in tables:
        indexes = _existing_indexes(inspector, "decision_reports")
        for idx_name in (
            "ix_decision_reports_user_created",
            "ix_decision_reports_product_id",
            "ix_decision_reports_user_id",
            "ix_decision_reports_id",
        ):
            if idx_name in indexes:
                op.drop_index(idx_name, table_name="decision_reports")
        op.drop_table("decision_reports")
