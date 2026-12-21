"""Add recently_viewed_products table for customer browsing history.

Revision ID: 0007_recently_viewed
Revises: 0006_enterprise_orders_payments_profiles
Create Date: 2026-12-19
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_recently_viewed"
down_revision: Union[str, Sequence[str], None] = (
    "0006_enterprise_orders_payments_profiles"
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

    if "recently_viewed_products" not in tables:
        op.create_table(
            "recently_viewed_products",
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
                sa.ForeignKey("products.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "view_count",
                sa.Integer(),
                nullable=False,
                server_default="1",
            ),
            sa.Column(
                "first_viewed_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            ),
            sa.Column(
                "last_viewed_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            ),
            sa.UniqueConstraint(
                "user_id",
                "product_id",
                name="uq_recently_viewed_user_product",
            ),
            sa.CheckConstraint(
                "view_count >= 1",
                name="ck_recently_viewed_count_positive",
            ),
        )

    indexes = _existing_indexes(inspector, "recently_viewed_products")
    if "ix_recently_viewed_products_id" not in indexes:
        op.create_index(
            "ix_recently_viewed_products_id",
            "recently_viewed_products",
            ["id"],
        )
    if "ix_recently_viewed_products_user_id" not in indexes:
        op.create_index(
            "ix_recently_viewed_products_user_id",
            "recently_viewed_products",
            ["user_id"],
        )
    if "ix_recently_viewed_products_product_id" not in indexes:
        op.create_index(
            "ix_recently_viewed_products_product_id",
            "recently_viewed_products",
            ["product_id"],
        )
    if "ix_recently_viewed_user_last" not in indexes:
        op.create_index(
            "ix_recently_viewed_user_last",
            "recently_viewed_products",
            ["user_id", "last_viewed_at"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = _existing_tables(inspector)

    if "recently_viewed_products" in tables:
        indexes = _existing_indexes(inspector, "recently_viewed_products")
        for idx_name in (
            "ix_recently_viewed_user_last",
            "ix_recently_viewed_products_product_id",
            "ix_recently_viewed_products_user_id",
            "ix_recently_viewed_products_id",
        ):
            if idx_name in indexes:
                op.drop_index(idx_name, table_name="recently_viewed_products")
        op.drop_table("recently_viewed_products")
