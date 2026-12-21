"""Data-access repository for customer recently viewed products."""

from datetime import datetime, timedelta, timezone
import math

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from backend.models.product import Product
from backend.models.recently_viewed import RecentlyViewedProduct


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def find_entry(
    db: Session, *, user_id: int, product_id: int
) -> RecentlyViewedProduct | None:
    """Return an existing recently viewed record for a user and product."""
    stmt = select(RecentlyViewedProduct).where(
        RecentlyViewedProduct.user_id == user_id,
        RecentlyViewedProduct.product_id == product_id,
    )
    return db.scalar(stmt)


def upsert_view(
    db: Session,
    *,
    user_id: int,
    product_id: int,
    dedup_seconds: int = 60,
) -> RecentlyViewedProduct:
    """Insert or update a deduplicated recently viewed product entry."""
    now = _utc_now()
    existing = find_entry(db, user_id=user_id, product_id=product_id)

    if existing is not None:
        last_ts = _as_utc(existing.last_viewed_at)
        if last_ts is None or (now - last_ts) >= timedelta(seconds=dedup_seconds):
            existing.view_count = int(existing.view_count or 1) + 1
        existing.last_viewed_at = now
        db.commit()
        db.refresh(existing)
        return existing

    entry = RecentlyViewedProduct(
        user_id=user_id,
        product_id=product_id,
        view_count=1,
        first_viewed_at=now,
        last_viewed_at=now,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def list_user_recently_viewed(
    db: Session,
    *,
    user_id: int,
    page: int = 1,
    page_size: int = 12,
) -> tuple[list[RecentlyViewedProduct], int, int]:
    """Return paginated active recently viewed products in reverse chronological order."""
    base_stmt = (
        select(RecentlyViewedProduct)
        .join(Product, RecentlyViewedProduct.product_id == Product.id)
        .where(
            RecentlyViewedProduct.user_id == user_id,
            Product.is_active.is_(True),
        )
    )
    total = db.scalar(select(func.count()).select_from(base_stmt.subquery())) or 0
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

    offset = (page - 1) * page_size
    rows = list(
        db.scalars(
            base_stmt.order_by(
                RecentlyViewedProduct.last_viewed_at.desc(),
                RecentlyViewedProduct.id.desc(),
            )
            .offset(offset)
            .limit(page_size)
        ).all()
    )
    return rows, total, total_pages


def delete_entry(db: Session, *, user_id: int, product_id: int) -> bool:
    """Delete a single recently viewed product owned by user_id."""
    entry = find_entry(db, user_id=user_id, product_id=product_id)
    if entry is None:
        return False
    db.delete(entry)
    db.commit()
    return True


def clear_user_history(db: Session, *, user_id: int) -> int:
    """Remove all recently viewed entries for user_id without touching interactions."""
    result = db.execute(
        delete(RecentlyViewedProduct).where(
            RecentlyViewedProduct.user_id == user_id
        )
    )
    db.commit()
    return int(result.rowcount or 0)


def list_recent_product_categories(
    db: Session, *, user_id: int, limit: int = 10
) -> list[tuple[int, str]]:
    """Return recently viewed active (product_id, category) pairs ordered newest first."""
    stmt = (
        select(Product.id, Product.category)
        .join(
            RecentlyViewedProduct,
            RecentlyViewedProduct.product_id == Product.id,
        )
        .where(
            RecentlyViewedProduct.user_id == user_id,
            Product.is_active.is_(True),
        )
        .order_by(
            RecentlyViewedProduct.last_viewed_at.desc(),
            RecentlyViewedProduct.id.desc(),
        )
        .limit(limit)
    )
    return [(int(pid), str(cat)) for pid, cat in db.execute(stmt).all() if cat]
