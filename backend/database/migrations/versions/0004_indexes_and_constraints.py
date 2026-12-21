"""Add composite query indexes and rating/stock/quantity check constraints.

Revision ID: 0004_indexes_and_constraints
Revises: 0003_add_commerce_and_ml_tables
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_indexes_and_constraints"
down_revision: Union[str, Sequence[str], None] = "0003_add_commerce_and_ml_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _existing_indexes(inspector, table_name: str) -> set[str]:
    return {idx["name"] for idx in inspector.get_indexes(table_name)}


def _existing_checks(inspector, table_name: str) -> set[str]:
    return {chk["name"] for chk in inspector.get_check_constraints(table_name) if chk.get("name")}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "ix_users_role_active" not in _existing_indexes(inspector, "users"):
        op.create_index("ix_users_role_active", "users", ["role", "is_active"])

    if "ix_orders_user_created" not in _existing_indexes(inspector, "orders"):
        op.create_index("ix_orders_user_created", "orders", ["user_id", "created_at"])

    prod_indexes = _existing_indexes(inspector, "products")
    prod_checks = _existing_checks(inspector, "products")
    if (
        "ix_products_active_category" not in prod_indexes
        or "ck_products_stock_nonnegative" not in prod_checks
    ):
        with op.batch_alter_table("products") as batch_op:
            if "ix_products_active_category" not in prod_indexes:
                batch_op.create_index(
                    "ix_products_active_category", ["is_active", "category"]
                )
            if "ck_products_stock_nonnegative" not in prod_checks:
                batch_op.create_check_constraint(
                    "ck_products_stock_nonnegative", "stock >= 0"
                )

    int_checks = _existing_checks(inspector, "interactions")
    if "ck_interactions_rating_range" not in int_checks:
        with op.batch_alter_table("interactions") as batch_op:
            batch_op.create_check_constraint(
                "ck_interactions_rating_range",
                "rating IS NULL OR (rating >= 1 AND rating <= 5)",
            )

    rev_checks = _existing_checks(inspector, "reviews")
    if "ck_reviews_rating_range" not in rev_checks:
        with op.batch_alter_table("reviews") as batch_op:
            batch_op.create_check_constraint(
                "ck_reviews_rating_range", "rating >= 1 AND rating <= 5"
            )

    cart_checks = _existing_checks(inspector, "cart_items")
    if "ck_cart_items_quantity_positive" not in cart_checks:
        with op.batch_alter_table("cart_items") as batch_op:
            batch_op.create_check_constraint(
                "ck_cart_items_quantity_positive", "quantity >= 1"
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "ck_cart_items_quantity_positive" in _existing_checks(inspector, "cart_items"):
        with op.batch_alter_table("cart_items") as batch_op:
            batch_op.drop_constraint("ck_cart_items_quantity_positive", type_="check")

    if "ck_reviews_rating_range" in _existing_checks(inspector, "reviews"):
        with op.batch_alter_table("reviews") as batch_op:
            batch_op.drop_constraint("ck_reviews_rating_range", type_="check")

    if "ck_interactions_rating_range" in _existing_checks(inspector, "interactions"):
        with op.batch_alter_table("interactions") as batch_op:
            batch_op.drop_constraint("ck_interactions_rating_range", type_="check")

    prod_indexes = _existing_indexes(inspector, "products")
    prod_checks = _existing_checks(inspector, "products")
    if (
        "ix_products_active_category" in prod_indexes
        or "ck_products_stock_nonnegative" in prod_checks
    ):
        with op.batch_alter_table("products") as batch_op:
            if "ck_products_stock_nonnegative" in prod_checks:
                batch_op.drop_constraint("ck_products_stock_nonnegative", type_="check")
            if "ix_products_active_category" in prod_indexes:
                batch_op.drop_index("ix_products_active_category")

    if "ix_orders_user_created" in _existing_indexes(inspector, "orders"):
        op.drop_index("ix_orders_user_created", table_name="orders")

    if "ix_users_role_active" in _existing_indexes(inspector, "users"):
        op.drop_index("ix_users_role_active", table_name="users")
