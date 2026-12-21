"""Product data-access repository with search, filtering, sorting, and pagination."""

import math

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from backend.models.interaction import Interaction
from backend.models.product import Product
from backend.models.review import Review


def get_product_by_id(
    db: Session,
    product_id: int,
    *,
    include_inactive: bool = False,
) -> Product | None:
    """Fetch a product by ID, optionally including deactivated items."""
    stmt = select(Product).where(Product.id == product_id)
    if not include_inactive:
        stmt = stmt.where(Product.is_active.is_(True))
    return db.scalar(stmt)


def get_products_by_ids(
    db: Session,
    product_ids: list[int],
    *,
    include_inactive: bool = False,
) -> list[Product]:
    """Fetch multiple products preserving requested order."""
    if not product_ids:
        return []
    stmt = select(Product).where(Product.id.in_(product_ids))
    if not include_inactive:
        stmt = stmt.where(Product.is_active.is_(True))
    rows = list(db.scalars(stmt).all())
    by_id = {p.id: p for p in rows}
    return [by_id[pid] for pid in product_ids if pid in by_id]


def get_product_by_name(db: Session, name: str) -> Product | None:
    """Case-insensitive lookup by product name."""
    stmt = select(Product).where(func.lower(Product.name) == name.strip().lower())
    return db.scalar(stmt)


def list_categories(db: Session, *, include_inactive: bool = False) -> list[str]:
    """Return sorted distinct product categories."""
    stmt = select(func.distinct(Product.category))
    if not include_inactive:
        stmt = stmt.where(Product.is_active.is_(True))
    stmt = stmt.order_by(Product.category.asc())
    return [c for c in db.scalars(stmt).all() if c]


def query_products(
    db: Session,
    *,
    search: str | None = None,
    category: str | None = None,
    sort_by: str = "newest",
    include_inactive: bool = False,
    in_stock_only: bool = False,
    page: int = 1,
    page_size: int = 50,
) -> tuple[list[Product], int, int]:
    """Filter, sort, and paginate products using SQLAlchemy queries."""
    interaction_counts = (
        select(
            Interaction.product_id.label("product_id"),
            func.count(Interaction.id).label("interaction_count"),
        )
        .group_by(Interaction.product_id)
        .subquery()
    )

    review_stats = (
        select(
            Review.product_id.label("product_id"),
            func.avg(Review.rating).label("avg_rating"),
        )
        .group_by(Review.product_id)
        .subquery()
    )

    interaction_rating_stats = (
        select(
            Interaction.product_id.label("product_id"),
            func.avg(Interaction.rating).label("avg_rating"),
        )
        .where(
            Interaction.interaction_type == "rating",
            Interaction.rating.is_not(None),
        )
        .group_by(Interaction.product_id)
        .subquery()
    )

    stmt = select(Product)

    if not include_inactive:
        stmt = stmt.where(Product.is_active.is_(True))

    if in_stock_only:
        stmt = stmt.where(Product.stock > 0)

    if category and category.lower() != "all":
        stmt = stmt.where(Product.category == category)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(pattern),
                Product.brand.ilike(pattern),
                Product.description.ilike(pattern),
                Product.category.ilike(pattern),
            )
        )

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

    if sort_by == "price_asc":
        stmt = stmt.order_by(Product.price.asc(), Product.id.desc())
    elif sort_by == "price_desc":
        stmt = stmt.order_by(Product.price.desc(), Product.id.desc())
    elif sort_by == "popularity":
        stmt = stmt.outerjoin(
            interaction_counts, Product.id == interaction_counts.c.product_id
        ).order_by(
            func.coalesce(interaction_counts.c.interaction_count, 0).desc(),
            Product.id.desc(),
        )
    elif sort_by == "rating":
        stmt = (
            stmt.outerjoin(review_stats, Product.id == review_stats.c.product_id)
            .outerjoin(
                interaction_rating_stats,
                Product.id == interaction_rating_stats.c.product_id,
            )
            .order_by(
                func.coalesce(
                    review_stats.c.avg_rating,
                    interaction_rating_stats.c.avg_rating,
                    0,
                ).desc(),
                Product.id.desc(),
            )
        )
    else:
        stmt = stmt.order_by(Product.id.desc())

    offset = (page - 1) * page_size
    items = list(db.scalars(stmt.offset(offset).limit(page_size)).all())
    return items, total, total_pages


def get_product_stats_map(
    db: Session, product_ids: list[int]
) -> dict[int, dict[str, float | int | None]]:
    """Fetch interaction counts and rating aggregates for a batch of product IDs."""
    if not product_ids:
        return {}

    counts_rows = db.execute(
        select(Interaction.product_id, func.count(Interaction.id))
        .where(Interaction.product_id.in_(product_ids))
        .group_by(Interaction.product_id)
    ).all()
    counts_map = {pid: int(cnt) for pid, cnt in counts_rows}

    review_rows = db.execute(
        select(
            Review.product_id,
            func.avg(Review.rating),
            func.count(Review.id),
        )
        .where(Review.product_id.in_(product_ids))
        .group_by(Review.product_id)
    ).all()
    review_map = {
        pid: (round(float(avg_r), 2) if avg_r is not None else None, int(cnt))
        for pid, avg_r, cnt in review_rows
    }

    rating_rows = db.execute(
        select(
            Interaction.product_id,
            func.avg(Interaction.rating),
            func.count(Interaction.id),
        )
        .where(
            Interaction.product_id.in_(product_ids),
            Interaction.interaction_type == "rating",
            Interaction.rating.is_not(None),
        )
        .group_by(Interaction.product_id)
    ).all()
    legacy_rating_map = {
        pid: (round(float(avg_r), 2) if avg_r is not None else None, int(cnt))
        for pid, avg_r, cnt in rating_rows
    }

    stats: dict[int, dict[str, float | int | None]] = {}
    for pid in product_ids:
        avg_r, rev_cnt = review_map.get(pid) or legacy_rating_map.get(pid, (None, 0))
        stats[pid] = {
            "average_rating": avg_r,
            "review_count": rev_cnt,
            "interaction_count": counts_map.get(pid, 0),
        }
    return stats


def list_products(
    db: Session,
    *,
    include_inactive: bool = False,
) -> list[Product]:
    """Return products ordered newest-first."""
    stmt = select(Product)
    if not include_inactive:
        stmt = stmt.where(Product.is_active.is_(True))
    stmt = stmt.order_by(Product.id.desc())
    return list(db.scalars(stmt).all())


def create_product(db: Session, product: Product) -> Product:
    """Insert and return a product."""
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


def save_product(db: Session, product: Product) -> Product:
    """Commit changes to an existing product."""
    db.commit()
    db.refresh(product)
    return product
