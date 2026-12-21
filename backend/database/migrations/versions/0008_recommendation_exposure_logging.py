"""Add recommended_product_ids_json to recommendation_logs for exposure logging.

Revision ID: 0008_recommendation_exposure_logging
Revises: 0007_recently_viewed
Create Date: 2026-12-19
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008_recommendation_exposure_logging"
down_revision: Union[str, Sequence[str], None] = "0007_recently_viewed"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _existing_columns(inspector, table_name: str) -> set[str]:
    return {col["name"] for col in inspector.get_columns(table_name)}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = _existing_columns(inspector, "recommendation_logs")

    if "recommended_product_ids_json" not in cols:
        with op.batch_alter_table("recommendation_logs") as batch_op:
            batch_op.add_column(
                sa.Column("recommended_product_ids_json", sa.Text(), nullable=True)
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = _existing_columns(inspector, "recommendation_logs")

    if "recommended_product_ids_json" in cols:
        with op.batch_alter_table("recommendation_logs") as batch_op:
            batch_op.drop_column("recommended_product_ids_json")
