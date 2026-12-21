r"""Idempotent catalog seeding script for SmartReco AI.

Safely inserts curated products into the database without dropping tables,
modifying existing user/product/interaction records, or creating duplicates.

Usage (Windows PowerShell):
    .\.venv\Scripts\python.exe scripts\seed_catalog.py
    .\.venv\Scripts\python.exe scripts\seed_catalog.py --dry-run
"""

import argparse
from decimal import Decimal
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.database.base import Base
from backend.database.connection import SessionLocal, engine
import backend.models  # noqa: F401  Ensure ORM metadata is loaded
from backend.models.product import Product
from backend.utils.validators import validate_http_url
from scripts.catalog_data import CATALOG_PRODUCTS


def validate_seed_entry(item: dict) -> None:
    """Validate a single catalog seed entry before inserting."""
    name = str(item.get("name", "")).strip()
    brand = str(item.get("brand", "")).strip()
    category = str(item.get("category", "")).strip()
    description = str(item.get("description", "")).strip()
    price = Decimal(str(item.get("price", 0)))
    discount = int(item.get("discount_percentage", 0))
    stock = int(item.get("stock", 0))
    image_url = item.get("image_url")

    if len(name) < 2:
        raise ValueError(f"Invalid product name: {name!r}")
    if not brand:
        raise ValueError(f"Missing brand for product: {name!r}")
    if len(category) < 2:
        raise ValueError(f"Invalid category for product: {name!r}")
    if len(description) < 5:
        raise ValueError(f"Invalid description for product: {name!r}")
    if price <= 0:
        raise ValueError(f"Price must be positive for product: {name!r}")
    if not (0 <= discount <= 90):
        raise ValueError(f"Discount must be 0..90 for product: {name!r}")
    if stock < 0:
        raise ValueError(f"Stock cannot be negative for product: {name!r}")
    validate_http_url(image_url)


def seed_products(
    db: Session,
    products: list[dict] | None = None,
    *,
    dry_run: bool = False,
) -> dict[str, int]:
    """Idempotently seed products into the given SQLAlchemy session.

    Existing products (matched case-insensitively by name) are preserved untouched.
    Returns summary counters: inserted, skipped, total_products, active_products.
    """
    items = products if products is not None else CATALOG_PRODUCTS

    existing_names = {
        name.strip().lower()
        for name in db.scalars(select(func.lower(Product.name))).all()
        if name
    }

    inserted = 0
    skipped = 0
    seen_in_batch: set[str] = set()

    for raw in items:
        validate_seed_entry(raw)
        name_clean = raw["name"].strip()
        key = name_clean.lower()

        if key in existing_names or key in seen_in_batch:
            skipped += 1
            continue

        seen_in_batch.add(key)
        if not dry_run:
            db.add(
                Product(
                    name=name_clean,
                    brand=raw["brand"].strip(),
                    description=raw["description"].strip(),
                    category=raw["category"].strip(),
                    price=Decimal(str(raw["price"])).quantize(Decimal("0.01")),
                    discount_percentage=int(raw.get("discount_percentage", 0)),
                    stock=int(raw["stock"]),
                    image_url=raw["image_url"].strip() if raw.get("image_url") else None,
                    is_active=True,
                )
            )
        inserted += 1

    if not dry_run and inserted > 0:
        db.commit()

    total_products = db.scalar(select(func.count(Product.id))) or 0
    active_products = (
        db.scalar(
            select(func.count(Product.id)).where(Product.is_active.is_(True))
        )
        or 0
    )

    return {
        "inserted": inserted,
        "skipped": skipped,
        "total_products": int(total_products),
        "active_products": int(active_products),
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Idempotently seed SmartReco AI product catalog."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate catalog and report what would be inserted without modifying DB.",
    )
    args = parser.parse_args()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        summary = seed_products(db, dry_run=args.dry_run)
        mode = "DRY RUN" if args.dry_run else "APPLIED"
        print(
            f"[{mode}] Seed summary: inserted={summary['inserted']}, "
            f"skipped={summary['skipped']}, "
            f"total_products={summary['total_products']}, "
            f"active_products={summary['active_products']}"
        )
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
