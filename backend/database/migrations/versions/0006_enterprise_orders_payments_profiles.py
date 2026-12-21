"""Add enterprise checkout, order tracking history, payments, and user profile columns.

Revision ID: 0006_enterprise_orders_payments_profiles
Revises: 0005_add_product_brand_and_discount
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_enterprise_orders_payments_profiles"
down_revision: Union[str, Sequence[str], None] = "0005_add_product_brand_and_discount"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _existing_tables(inspector) -> set[str]:
    return set(inspector.get_table_names())


def _existing_columns(inspector, table_name: str) -> set[str]:
    return {col["name"] for col in inspector.get_columns(table_name)}


def _existing_indexes(inspector, table_name: str) -> set[str]:
    return {idx["name"] for idx in inspector.get_indexes(table_name)}


def _existing_uniques(inspector, table_name: str) -> set[str]:
    return {
        uc["name"]
        for uc in inspector.get_unique_constraints(table_name)
        if uc.get("name")
    }


def _existing_checks(inspector, table_name: str) -> set[str]:
    return {
        chk["name"]
        for chk in inspector.get_check_constraints(table_name)
        if chk.get("name")
    }


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = _existing_tables(inspector)

    # 1. Users profile & default delivery address fields
    user_cols = _existing_columns(inspector, "users")
    with op.batch_alter_table("users") as batch_op:
        if "phone" not in user_cols:
            batch_op.add_column(sa.Column("phone", sa.String(length=20), nullable=True))
        if "default_address_line1" not in user_cols:
            batch_op.add_column(
                sa.Column("default_address_line1", sa.String(length=255), nullable=True)
            )
        if "default_address_line2" not in user_cols:
            batch_op.add_column(
                sa.Column("default_address_line2", sa.String(length=255), nullable=True)
            )
        if "default_city" not in user_cols:
            batch_op.add_column(
                sa.Column("default_city", sa.String(length=100), nullable=True)
            )
        if "default_state" not in user_cols:
            batch_op.add_column(
                sa.Column("default_state", sa.String(length=100), nullable=True)
            )
        if "default_postal_code" not in user_cols:
            batch_op.add_column(
                sa.Column("default_postal_code", sa.String(length=20), nullable=True)
            )
        if "default_country" not in user_cols:
            batch_op.add_column(
                sa.Column(
                    "default_country",
                    sa.String(length=80),
                    nullable=True,
                    server_default="India",
                )
            )

    # 2. Orders enterprise checkout & snapshot columns
    order_cols = _existing_columns(inspector, "orders")
    order_idx = _existing_indexes(inspector, "orders")
    order_uq = _existing_uniques(inspector, "orders")
    order_chk = _existing_checks(inspector, "orders")
    with op.batch_alter_table("orders") as batch_op:
        if "order_number" not in order_cols:
            batch_op.add_column(
                sa.Column("order_number", sa.String(length=40), nullable=True)
            )
        if "idempotency_key" not in order_cols:
            batch_op.add_column(
                sa.Column("idempotency_key", sa.String(length=100), nullable=True)
            )
        if "subtotal_amount" not in order_cols:
            batch_op.add_column(
                sa.Column(
                    "subtotal_amount",
                    sa.Numeric(12, 2),
                    nullable=False,
                    server_default="0.00",
                )
            )
        if "discount_amount" not in order_cols:
            batch_op.add_column(
                sa.Column(
                    "discount_amount",
                    sa.Numeric(12, 2),
                    nullable=False,
                    server_default="0.00",
                )
            )
        if "shipping_charge" not in order_cols:
            batch_op.add_column(
                sa.Column(
                    "shipping_charge",
                    sa.Numeric(10, 2),
                    nullable=False,
                    server_default="0.00",
                )
            )
        if "payment_method" not in order_cols:
            batch_op.add_column(
                sa.Column(
                    "payment_method",
                    sa.String(length=30),
                    nullable=False,
                    server_default="cod",
                )
            )
        if "payment_status" not in order_cols:
            batch_op.add_column(
                sa.Column(
                    "payment_status",
                    sa.String(length=30),
                    nullable=False,
                    server_default="pending",
                )
            )
        for col_name, length in (
            ("recipient_name", 120),
            ("recipient_phone", 20),
            ("recipient_email", 255),
            ("address_line1", 255),
            ("address_line2", 255),
            ("city", 100),
            ("state", 100),
            ("postal_code", 20),
            ("country", 80),
        ):
            if col_name not in order_cols:
                batch_op.add_column(
                    sa.Column(col_name, sa.String(length=length), nullable=True)
                )

        if "ix_orders_order_number" not in order_idx:
            batch_op.create_index("ix_orders_order_number", ["order_number"], unique=True)
        if "ix_orders_payment_status" not in order_idx:
            batch_op.create_index("ix_orders_payment_status", ["payment_status"])
        if "uq_orders_user_idempotency" not in order_uq:
            batch_op.create_unique_constraint(
                "uq_orders_user_idempotency",
                ["user_id", "idempotency_key"],
            )
        if "ck_orders_total_nonnegative" not in order_chk:
            batch_op.create_check_constraint(
                "ck_orders_total_nonnegative",
                "total_amount >= 0",
            )

    # 3. Order items richer snapshots
    item_cols = _existing_columns(inspector, "order_items")
    with op.batch_alter_table("order_items") as batch_op:
        if "product_brand_snapshot" not in item_cols:
            batch_op.add_column(
                sa.Column("product_brand_snapshot", sa.String(length=100), nullable=True)
            )
        if "product_category_snapshot" not in item_cols:
            batch_op.add_column(
                sa.Column(
                    "product_category_snapshot", sa.String(length=100), nullable=True
                )
            )
        if "product_image_snapshot" not in item_cols:
            batch_op.add_column(
                sa.Column("product_image_snapshot", sa.String(length=500), nullable=True)
            )
        if "mrp_snapshot" not in item_cols:
            batch_op.add_column(
                sa.Column("mrp_snapshot", sa.Numeric(10, 2), nullable=True)
            )
        if "discount_percentage_snapshot" not in item_cols:
            batch_op.add_column(
                sa.Column(
                    "discount_percentage_snapshot",
                    sa.Integer(),
                    nullable=False,
                    server_default="0",
                )
            )

    # 4. Order status history table
    if "order_status_history" not in tables:
        op.create_table(
            "order_status_history",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "order_id",
                sa.Integer(),
                sa.ForeignKey("orders.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("from_status", sa.String(length=30), nullable=True),
            sa.Column("to_status", sa.String(length=30), nullable=False),
            sa.Column(
                "changed_by_user_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_order_status_history_order_id",
            "order_status_history",
            ["order_id"],
        )

    # 5. Payments table
    if "payments" not in tables:
        op.create_table(
            "payments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "order_id",
                sa.Integer(),
                sa.ForeignKey("orders.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "user_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("payment_method", sa.String(length=30), nullable=False),
            sa.Column("provider", sa.String(length=40), nullable=False),
            sa.Column("gateway_order_id", sa.String(length=120), nullable=True),
            sa.Column("gateway_payment_id", sa.String(length=120), nullable=True),
            sa.Column("amount", sa.Numeric(12, 2), nullable=False),
            sa.Column(
                "currency",
                sa.String(length=10),
                nullable=False,
                server_default="INR",
            ),
            sa.Column(
                "status",
                sa.String(length=30),
                nullable=False,
                server_default="pending",
            ),
            sa.Column(
                "signature_verified",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("0"),
            ),
            sa.Column("failure_reason", sa.Text(), nullable=True),
            sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("amount >= 0", name="ck_payments_amount_nonnegative"),
            sa.UniqueConstraint("order_id", name="uq_payments_order_id"),
            sa.UniqueConstraint(
                "gateway_payment_id", name="uq_payments_gateway_payment_id"
            ),
        )
        op.create_index("ix_payments_order_id", "payments", ["order_id"])
        op.create_index("ix_payments_user_id", "payments", ["user_id"])
        op.create_index("ix_payments_status", "payments", ["status"])
        op.create_index(
            "ix_payments_gateway_order_id", "payments", ["gateway_order_id"]
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = _existing_tables(inspector)

    if "payments" in tables:
        op.drop_table("payments")
    if "order_status_history" in tables:
        op.drop_table("order_status_history")

    item_cols = _existing_columns(inspector, "order_items")
    with op.batch_alter_table("order_items") as batch_op:
        for col_name in (
            "discount_percentage_snapshot",
            "mrp_snapshot",
            "product_image_snapshot",
            "product_category_snapshot",
            "product_brand_snapshot",
        ):
            if col_name in item_cols:
                batch_op.drop_column(col_name)

    order_cols = _existing_columns(inspector, "orders")
    order_idx = _existing_indexes(inspector, "orders")
    order_uq = _existing_uniques(inspector, "orders")
    order_chk = _existing_checks(inspector, "orders")
    with op.batch_alter_table("orders") as batch_op:
        if "ck_orders_total_nonnegative" in order_chk:
            batch_op.drop_constraint("ck_orders_total_nonnegative", type_="check")
        if "uq_orders_user_idempotency" in order_uq:
            batch_op.drop_constraint("uq_orders_user_idempotency", type_="unique")
        if "ix_orders_payment_status" in order_idx:
            batch_op.drop_index("ix_orders_payment_status")
        if "ix_orders_order_number" in order_idx:
            batch_op.drop_index("ix_orders_order_number")
        for col_name in (
            "country",
            "postal_code",
            "state",
            "city",
            "address_line2",
            "address_line1",
            "recipient_email",
            "recipient_phone",
            "recipient_name",
            "payment_status",
            "payment_method",
            "shipping_charge",
            "discount_amount",
            "subtotal_amount",
            "idempotency_key",
            "order_number",
        ):
            if col_name in order_cols:
                batch_op.drop_column(col_name)

    user_cols = _existing_columns(inspector, "users")
    with op.batch_alter_table("users") as batch_op:
        for col_name in (
            "default_country",
            "default_postal_code",
            "default_state",
            "default_city",
            "default_address_line2",
            "default_address_line1",
            "phone",
        ):
            if col_name in user_cols:
                batch_op.drop_column(col_name)
