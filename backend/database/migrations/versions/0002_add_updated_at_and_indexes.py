"""Add updated_at timestamps and query performance indexes.

Revision ID: 0002_add_updated_at_and_indexes
Revises: 0001_initial_baseline
Create Date: 2026-12-16
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_add_updated_at_and_indexes"
down_revision: Union[str, Sequence[str], None] = "0001_initial_baseline"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True)
        )
    op.execute("UPDATE users SET updated_at = created_at WHERE updated_at IS NULL")

    with op.batch_alter_table("products") as batch_op:
        batch_op.add_column(
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_index("ix_products_is_active", ["is_active"], unique=False)
    op.execute("UPDATE products SET updated_at = created_at WHERE updated_at IS NULL")

    op.create_index(
        "ix_interactions_user_product_type",
        "interactions",
        ["user_id", "product_id", "interaction_type"],
        unique=False,
    )
    op.create_index(
        "ix_interactions_created_at",
        "interactions",
        ["created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_interactions_created_at", table_name="interactions")
    op.drop_index("ix_interactions_user_product_type", table_name="interactions")

    with op.batch_alter_table("products") as batch_op:
        batch_op.drop_index("ix_products_is_active")
        batch_op.drop_column("updated_at")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("updated_at")
