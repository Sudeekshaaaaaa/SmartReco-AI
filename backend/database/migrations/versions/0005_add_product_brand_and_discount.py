"""Add brand and discount_percentage columns to products table.

Revision ID: 0005_add_product_brand_and_discount
Revises: 0004_indexes_and_constraints
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_add_product_brand_and_discount"
down_revision: Union[str, Sequence[str], None] = "0004_indexes_and_constraints"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _existing_columns(inspector, table_name: str) -> set[str]:
    return {col["name"] for col in inspector.get_columns(table_name)}


def _existing_indexes(inspector, table_name: str) -> set[str]:
    return {idx["name"] for idx in inspector.get_indexes(table_name)}


def _existing_checks(inspector, table_name: str) -> set[str]:
    return {
        chk["name"]
        for chk in inspector.get_check_constraints(table_name)
        if chk.get("name")
    }


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    cols = _existing_columns(inspector, "products")
    indexes = _existing_indexes(inspector, "products")
    checks = _existing_checks(inspector, "products")

    with op.batch_alter_table("products") as batch_op:
        if "brand" not in cols:
            batch_op.add_column(
                sa.Column("brand", sa.String(length=100), nullable=True)
            )
        if "discount_percentage" not in cols:
            batch_op.add_column(
                sa.Column(
                    "discount_percentage",
                    sa.Integer(),
                    nullable=False,
                    server_default="0",
                )
            )
        if "ix_products_brand" not in indexes:
            batch_op.create_index("ix_products_brand", ["brand"])
        if "ck_products_discount_range" not in checks:
            batch_op.create_check_constraint(
                "ck_products_discount_range",
                "discount_percentage >= 0 AND discount_percentage <= 90",
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    cols = _existing_columns(inspector, "products")
    indexes = _existing_indexes(inspector, "products")
    checks = _existing_checks(inspector, "products")

    with op.batch_alter_table("products") as batch_op:
        if "ck_products_discount_range" in checks:
            batch_op.drop_constraint(
                "ck_products_discount_range", type_="check"
            )
        if "ix_products_brand" in indexes:
            batch_op.drop_index("ix_products_brand")
        if "discount_percentage" in cols:
            batch_op.drop_column("discount_percentage")
        if "brand" in cols:
            batch_op.drop_column("brand")
