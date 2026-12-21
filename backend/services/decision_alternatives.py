"""Read-only smart alternative discovery for SmartReco Decision Twin.

Reuses product repository queries and read-only calls to the existing hybrid
recommender without modifying ML weights or writing RecommendationLog entries.
"""

from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.ml.hybrid_recommender import recommend_similar_products
from backend.models.product import Product
from backend.repositories import product_repo
from backend.services.decision_scoring import (
    EVIDENCE_INFERRED,
    EVIDENCE_INSUFFICIENT,
    EVIDENCE_VERIFIED,
    score_product_suitability,
)


def _gather_candidates(
    db: Session,
    *,
    target_product: Product,
    max_candidates: int = 25,
) -> list[Product]:
    """Collect active, in-stock candidate alternatives without side effects."""
    seen_ids: set[int] = {target_product.id}
    candidates: list[Product] = []

    # 1. Read-only neighbors from existing Item-CF recommender (no log writes).
    if target_product.is_active:
        try:
            sim_items, _strategy = recommend_similar_products(
                db, product_id=target_product.id, limit=6
            )
            for entry in sim_items:
                prod = entry.get("product")
                if (
                    prod is not None
                    and prod.id not in seen_ids
                    and prod.is_active
                    and prod.stock > 0
                ):
                    seen_ids.add(prod.id)
                    candidates.append(prod)
        except LookupError:
            pass

    # 2. Same-category active in-stock products from the live catalogue.
    stmt = (
        select(Product)
        .where(
            Product.is_active.is_(True),
            Product.stock > 0,
            Product.category == target_product.category,
            Product.id != target_product.id,
        )
        .order_by(Product.price.asc(), Product.id.asc())
        .limit(max_candidates)
    )
    for prod in db.scalars(stmt).all():
        if prod.id not in seen_ids:
            seen_ids.add(prod.id)
            candidates.append(prod)
        if len(candidates) >= max_candidates:
            break

    return candidates


def discover_alternatives(
    db: Session,
    *,
    target_product: Product,
    target_scoring: dict[str, Any],
    max_budget: Decimal | None = None,
    usage_text: str | None = None,
    preferred_brand: str | None = None,
    required_features: list[str] | None = None,
    priorities: list[str] | None = None,
    limit: int = 3,
) -> list[dict[str, Any]]:
    """Return up to `limit` DB-backed alternatives scored with identical rules."""
    candidates = _gather_candidates(db, target_product=target_product)
    if not candidates:
        return []

    stats_map = product_repo.get_product_stats_map(
        db, [c.id for c in candidates]
    )

    target_facts = target_scoring["facts"]
    target_score = float(target_scoring["suitability_score"])
    target_price = float(target_facts["price"])
    target_rating = target_facts.get("average_rating")
    target_matched = {
        m["feature"] for m in target_scoring["feature_matches"] if m["matched"]
    }

    scored: list[dict[str, Any]] = []
    for prod in candidates:
        alt_scoring = score_product_suitability(
            product=prod,
            stats=stats_map.get(prod.id),
            max_budget=max_budget,
            usage_text=usage_text,
            preferred_brand=preferred_brand,
            required_features=required_features,
            priorities=priorities,
        )
        alt_facts = alt_scoring["facts"]
        alt_score = float(alt_scoring["suitability_score"])
        alt_price = float(alt_facts["price"])
        alt_rating = alt_facts.get("average_rating")

        price_delta = round(alt_price - target_price, 2)
        score_delta = round(alt_score - target_score, 2)

        if alt_rating is not None and target_rating is not None:
            rating_delta: float | None = round(float(alt_rating) - float(target_rating), 2)
            rating_evidence = EVIDENCE_VERIFIED
        else:
            rating_delta = None
            rating_evidence = EVIDENCE_INSUFFICIENT

        alt_matched = [
            m["feature"] for m in alt_scoring["feature_matches"] if m["matched"]
        ]
        alt_missing = [
            m["feature"] for m in alt_scoring["feature_matches"] if not m["matched"]
        ]
        extra_features = [f for f in alt_matched if f not in target_matched]

        reasons: list[str] = []
        if score_delta > 0:
            reasons.append(f"scores +{score_delta:.1f} pts higher")
        if price_delta < 0:
            reasons.append(f"₹{abs(price_delta):,.2f} cheaper")
        elif price_delta > 0 and score_delta > 0:
            reasons.append(f"₹{price_delta:,.2f} higher for stronger requirement match")
        if extra_features:
            reasons.append(f"adds verified mention of: {', '.join(extra_features)}")
        if rating_delta is not None and rating_delta > 0:
            reasons.append(f"+{rating_delta:.2f} higher customer rating")
        if not reasons:
            reasons.append("in-stock alternative in the same category")

        scored.append(
            {
                "product_id": prod.id,
                "name": prod.name,
                "brand": prod.brand,
                "category": prod.category,
                "price": alt_price,
                "discount_percentage": int(prod.discount_percentage or 0),
                "stock": int(prod.stock),
                "is_active": bool(prod.is_active),
                "average_rating": alt_rating,
                "review_count": int(alt_facts.get("review_count") or 0),
                "image_url": prod.image_url,
                "suitability_score": alt_score,
                "score_delta": score_delta,
                "price_delta": price_delta,
                "rating_delta": rating_delta,
                "rating_evidence_status": rating_evidence,
                "matched_features": alt_matched,
                "missing_features": alt_missing,
                "extra_features": extra_features,
                "stock_status": "in_stock" if prod.stock > 0 else "out_of_stock",
                "reason": "; ".join(reasons).capitalize() + ".",
                "evidence_status": EVIDENCE_INFERRED,
            }
        )

    # Prioritize higher suitability score, then lower price, then higher stock.
    scored.sort(
        key=lambda a: (
            -a["suitability_score"],
            a["price"],
            -a["stock"],
            a["product_id"],
        )
    )
    return scored[: max(0, limit)]
