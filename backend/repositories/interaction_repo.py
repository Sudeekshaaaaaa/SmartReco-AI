"""Interaction data-access repository."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models.interaction import Interaction
from backend.models.product import Product


def create_interaction(
    db: Session,
    *,
    user_id: int,
    product_id: int,
    interaction_type: str,
    rating: float | None = None,
) -> Interaction:
    """Persist a user-product interaction event."""
    interaction = Interaction(
        user_id=user_id,
        product_id=product_id,
        interaction_type=interaction_type,
        rating=rating,
    )
    db.add(interaction)
    db.commit()
    db.refresh(interaction)
    return interaction


def find_existing_interaction(
    db: Session,
    *,
    user_id: int,
    product_id: int,
    interaction_type: str,
) -> Interaction | None:
    """Find the latest interaction of a given type for a user and product."""
    stmt = (
        select(Interaction)
        .where(
            Interaction.user_id == user_id,
            Interaction.product_id == product_id,
            Interaction.interaction_type == interaction_type,
        )
        .order_by(Interaction.id.desc())
        .limit(1)
    )
    return db.scalar(stmt)


def save_interaction(db: Session, interaction: Interaction) -> Interaction:
    """Commit changes to an interaction record."""
    db.commit()
    db.refresh(interaction)
    return interaction


def delete_matching_interactions(
    db: Session,
    *,
    user_id: int,
    product_id: int,
    interaction_type: str,
    limit: int | None = None,
    commit: bool = True,
) -> int:
    """Delete matching interaction rows (most recent first) and return deleted count."""
    stmt = (
        select(Interaction)
        .where(
            Interaction.user_id == user_id,
            Interaction.product_id == product_id,
            Interaction.interaction_type == interaction_type,
        )
        .order_by(Interaction.id.desc())
    )
    if limit is not None:
        stmt = stmt.limit(limit)

    rows = list(db.scalars(stmt).all())
    for row in rows:
        db.delete(row)

    if commit:
        db.commit()
    return len(rows)


def list_user_interactions_with_products(
    db: Session,
    user_id: int,
    *,
    interaction_type: str | None = None,
    page: int = 1,
    page_size: int = 50,
) -> list[tuple[Interaction, str | None, str | None]]:
    """List a user's interactions joined with product name and category."""
    stmt = (
        select(Interaction, Product.name, Product.category)
        .outerjoin(Product, Interaction.product_id == Product.id)
        .where(Interaction.user_id == user_id)
    )
    if interaction_type:
        stmt = stmt.where(Interaction.interaction_type == interaction_type)
    stmt = (
        stmt.order_by(Interaction.created_at.desc(), Interaction.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return list(db.execute(stmt).all())


def get_user_interaction_summary(db: Session, user_id: int) -> dict[str, int]:
    """Count interactions grouped by interaction_type for a user."""
    rows = db.execute(
        select(Interaction.interaction_type, func.count(Interaction.id))
        .where(Interaction.user_id == user_id)
        .group_by(Interaction.interaction_type)
    ).all()
    return {itype: int(count) for itype, count in rows}
