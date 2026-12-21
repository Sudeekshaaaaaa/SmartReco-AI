"""Product management business logic."""

import re

from sqlalchemy.orm import Session

from backend.models.product import Product
from backend.repositories import product_repo
from backend.schemas.product import (
    ProductCompareFieldDiff,
    ProductCompareItem,
    ProductCompareResponse,
    ProductCreate,
    ProductResponse,
    ProductUpdate,
)
from backend.services.pricing_service import compute_mrp_from_price, quantize_money


class DuplicateProductError(ValueError):
    """Raised when creating or renaming to an already-used product name."""


def _enrich_products(db: Session, products: list[Product]) -> list[ProductResponse]:
    stats_map = product_repo.get_product_stats_map(
        db, [product.id for product in products]
    )
    enriched: list[ProductResponse] = []
    for product in products:
        base = ProductResponse.model_validate(product)
        stats = stats_map.get(product.id, {})
        base.average_rating = stats.get("average_rating")  # type: ignore[assignment]
        base.review_count = int(stats.get("review_count") or 0)
        base.interaction_count = int(stats.get("interaction_count") or 0)
        enriched.append(base)
    return enriched


def get_all_products(
    db: Session,
    *,
    search: str | None = None,
    category: str | None = None,
    sort_by: str = "newest",
    in_stock_only: bool = False,
    include_inactive: bool = False,
    page: int = 1,
    page_size: int = 50,
) -> list[ProductResponse]:
    """Return filtered, sorted products with rating and popularity stats."""
    items, _total, _total_pages = product_repo.query_products(
        db,
        search=search,
        category=category,
        sort_by=sort_by,
        include_inactive=include_inactive,
        in_stock_only=in_stock_only,
        page=page,
        page_size=page_size,
    )
    return _enrich_products(db, items)


def get_paginated_catalog(
    db: Session,
    *,
    search: str | None = None,
    category: str | None = None,
    sort_by: str = "newest",
    in_stock_only: bool = False,
    include_inactive: bool = False,
    page: int = 1,
    page_size: int = 12,
) -> dict:
    """Return a paginated product catalog envelope with category facets."""
    items, total, total_pages = product_repo.query_products(
        db,
        search=search,
        category=category,
        sort_by=sort_by,
        include_inactive=include_inactive,
        in_stock_only=in_stock_only,
        page=page,
        page_size=page_size,
    )
    categories = product_repo.list_categories(db, include_inactive=include_inactive)
    return {
        "items": _enrich_products(db, items),
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "categories": categories,
    }


def get_product_by_id(
    product_id: int,
    db: Session,
    *,
    include_inactive: bool = False,
) -> ProductResponse | None:
    """Fetch a single product with stats."""
    product = product_repo.get_product_by_id(
        db, product_id, include_inactive=include_inactive
    )
    if not product:
        return None
    return _enrich_products(db, [product])[0]


def create_product(data: ProductCreate, db: Session) -> ProductResponse:
    """Create a product while preventing duplicate product names."""
    existing = product_repo.get_product_by_name(db, data.name)
    if existing is not None:
        raise DuplicateProductError(
            "A product with this name already exists."
        )

    product = Product(
        name=data.name,
        brand=data.brand,
        description=data.description,
        category=data.category,
        price=data.price,
        discount_percentage=data.discount_percentage,
        image_url=data.image_url,
        stock=data.stock,
        is_active=True,
    )
    saved = product_repo.create_product(db, product)
    return _enrich_products(db, [saved])[0]


def update_product(
    product_id: int,
    data: ProductUpdate,
    db: Session,
) -> ProductResponse | None:
    """Update product fields (including reactivating inactive products)."""
    product = product_repo.get_product_by_id(
        db, product_id, include_inactive=True
    )
    if not product:
        return None

    update_data = data.model_dump(exclude_unset=True)

    if "name" in update_data and update_data["name"] is not None:
        conflict = product_repo.get_product_by_name(db, update_data["name"])
        if conflict is not None and conflict.id != product.id:
            raise DuplicateProductError(
                "Another product with this name already exists."
            )

    for field, value in update_data.items():
        setattr(product, field, value)

    saved = product_repo.save_product(db, product)
    return _enrich_products(db, [saved])[0]


def deactivate_product(product_id: int, db: Session) -> ProductResponse | None:
    """Soft-delete (deactivate) a product."""
    product = product_repo.get_product_by_id(
        db, product_id, include_inactive=True
    )
    if not product:
        return None
    product.is_active = False
    saved = product_repo.save_product(db, product)
    return _enrich_products(db, [saved])[0]


def reactivate_product(product_id: int, db: Session) -> ProductResponse | None:
    """Restore a previously deactivated product."""
    product = product_repo.get_product_by_id(
        db, product_id, include_inactive=True
    )
    if not product:
        return None
    product.is_active = True
    saved = product_repo.save_product(db, product)
    return _enrich_products(db, [saved])[0]


def _extract_spec_highlights(description: str) -> list[str]:
    """Split factual product description into concise bullet points without inventing specs."""
    cleaned = (description or "").strip()
    if not cleaned:
        return []
    parts = [
        segment.strip(" .;•-")
        for segment in re.split(r"[;•|\n]+|,\s+(?=[A-Z0-9])", cleaned)
        if segment and segment.strip(" .;•-")
    ]
    return parts[:5] if len(parts) > 1 else [cleaned]


def _availability_label(stock: int) -> str:
    if stock <= 0:
        return "Out of Stock"
    if stock <= 5:
        return f"Low Stock ({stock} left)"
    return f"In Stock ({stock} available)"


def compare_products(
    db: Session,
    *,
    product_ids: list[int],
) -> ProductCompareResponse:
    """Compare 1-4 active products side-by-side using factual database values only."""
    dedup_ids: list[int] = []
    for pid in product_ids:
        if pid not in dedup_ids:
            dedup_ids.append(pid)

    if not dedup_ids:
        raise ValueError("Please select at least one product to compare.")
    if len(dedup_ids) > 4:
        raise ValueError("You can compare at most 4 products at once.")

    products = product_repo.get_products_by_ids(
        db, dedup_ids, include_inactive=False
    )
    if len(products) != len(dedup_ids):
        raise LookupError(
            "One or more selected products were not found or are unavailable."
        )

    enriched = _enrich_products(db, products)
    compare_items: list[ProductCompareItem] = []
    for prod in enriched:
        unit_price = quantize_money(prod.price)
        mrp = compute_mrp_from_price(unit_price, int(prod.discount_percentage or 0))
        compare_items.append(
            ProductCompareItem(
                product=prod,
                mrp_price=mrp,
                availability_status=_availability_label(int(prod.stock)),
                specification_highlights=_extract_spec_highlights(prod.description),
            )
        )

    field_specs: list[tuple[str, str, dict[int, str | None]]] = [
        (
            "price",
            "Selling Price",
            {
                item.product.id: f"₹{quantize_money(item.product.price):,.2f}"
                for item in compare_items
            },
        ),
        (
            "discount_percentage",
            "Discount",
            {
                item.product.id: (
                    f"{item.product.discount_percentage}% OFF"
                    if (item.product.discount_percentage or 0) > 0
                    else "No discount"
                )
                for item in compare_items
            },
        ),
        (
            "category",
            "Category",
            {item.product.id: item.product.category for item in compare_items},
        ),
        (
            "brand",
            "Brand",
            {
                item.product.id: item.product.brand.strip()
                if item.product.brand and item.product.brand.strip()
                else None
                for item in compare_items
            },
        ),
        (
            "average_rating",
            "Customer Rating",
            {
                item.product.id: (
                    f"{item.product.average_rating:.1f} / 5 ({item.product.review_count} reviews)"
                    if item.product.average_rating is not None
                    else None
                )
                for item in compare_items
            },
        ),
        (
            "availability_status",
            "Availability",
            {
                item.product.id: item.availability_status
                for item in compare_items
            },
        ),
    ]

    differences: list[ProductCompareFieldDiff] = []
    for field_name, label, values_map in field_specs:
        distinct = {val for val in values_map.values()}
        differences.append(
            ProductCompareFieldDiff(
                field=field_name,
                label=label,
                has_difference=len(compare_items) > 1 and len(distinct) > 1,
                values=values_map,
            )
        )

    lowest_price_id: int | None = None
    prices = [(item.product.id, quantize_money(item.product.price)) for item in compare_items]
    if len({p for _id, p in prices}) > 1:
        lowest_price_id = min(prices, key=lambda pair: pair[1])[0]

    highest_rated_id: int | None = None
    rated = [
        (item.product.id, item.product.average_rating)
        for item in compare_items
        if item.product.average_rating is not None
    ]
    if len({r for _id, r in rated}) > 1:
        highest_rated_id = max(rated, key=lambda pair: pair[1])[0]

    highest_discount_id: int | None = None
    discounts = [
        (item.product.id, int(item.product.discount_percentage or 0))
        for item in compare_items
    ]
    if len({d for _id, d in discounts}) > 1 and max(d for _id, d in discounts) > 0:
        highest_discount_id = max(discounts, key=lambda pair: pair[1])[0]

    return ProductCompareResponse(
        items=compare_items,
        differences=differences,
        lowest_price_product_id=lowest_price_id,
        highest_rated_product_id=highest_rated_id,
        highest_discount_product_id=highest_discount_id,
    )
