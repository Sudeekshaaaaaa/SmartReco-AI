"""Hybrid recommender combining User-CF, Item-CF, Popularity, and Cold-Start fallback."""

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.ml.item_cf import get_similar_items, recommend_item_cf
from backend.ml.matrix_builder import DEFAULT_INTERACTION_WEIGHTS, build_user_item_matrix
from backend.ml.user_cf import recommend_user_cf
from backend.models.interaction import Interaction
from backend.models.product import Product
from backend.repositories import recently_viewed_repo


def _min_max_normalize(scores: dict[int, float]) -> dict[int, float]:
    if not scores:
        return {}
    max_val = max(scores.values())
    min_val = min(scores.values())
    if max_val <= 0:
        return {k: 0.0 for k in scores}
    if max_val == min_val:
        return {k: 1.0 for k in scores}
    return {k: (v - min_val) / (max_val - min_val) for k, v in scores.items()}


def get_popularity_scores(db: Session) -> tuple[dict[int, float], dict[int, Product]]:
    """Compute popularity scores for all active products from real DB interactions."""
    products = list(
        db.scalars(select(Product).where(Product.is_active.is_(True))).all()
    )
    if not products:
        return {}, {}

    product_map = {p.id: p for p in products}
    raw_pop: dict[int, float] = {p.id: 0.0 for p in products}

    rows = db.execute(
        select(
            Interaction.product_id,
            Interaction.interaction_type,
            Interaction.rating,
        ).where(Interaction.product_id.in_(list(product_map.keys())))
    ).all()

    for pid, itype, rating in rows:
        if itype == "rating" and rating is not None:
            raw_pop[pid] += float(rating)
        else:
            raw_pop[pid] += DEFAULT_INTERACTION_WEIGHTS.get(itype, 1.0)

    return raw_pop, product_map


def _get_user_top_categories(db: Session, user_id: int) -> set[str]:
    rows = db.execute(
        select(Product.category, func.count(Interaction.id))
        .join(Interaction, Interaction.product_id == Product.id)
        .where(
            Interaction.user_id == user_id,
            Product.is_active.is_(True),
        )
        .group_by(Product.category)
        .order_by(func.count(Interaction.id).desc())
    ).all()
    return {cat for cat, _cnt in rows if cat}


def score_hybrid_from_matrix(
    matrix: pd.DataFrame,
    *,
    user_id: int,
    product_map: dict[int, Product],
    raw_pop: dict[int, float],
    preferred_categories: set[str],
    recent_category_ranks: dict[str, int] | None = None,
    recent_product_ids: list[int] | None = None,
    limit: int = 10,
    similarity_method: str = "cosine",
    strategy: str = "hybrid",
    user_cf_weight: float = 0.55,
    item_cf_weight: float = 0.35,
    popularity_weight: float = 0.10,
) -> tuple[list[dict], str]:
    """Rank unseen active products from a prebuilt user-item matrix and popularity map.

    Shared by both online recommendation serving and offline leak-free evaluation.
    """
    if not product_map:
        return [], "empty_catalog"

    pop_norm = _min_max_normalize(raw_pop)

    user_recs = (
        recommend_user_cf(
            matrix,
            user_id,
            limit=max(limit * 3, len(product_map)),
            method=similarity_method,
            exclude_interacted=True,
        )
        if strategy in {"hybrid", "user_cf"}
        else []
    )
    item_recs = (
        recommend_item_cf(
            matrix,
            user_id,
            limit=max(limit * 3, len(product_map)),
            exclude_interacted=True,
        )
        if strategy in {"hybrid", "item_cf"}
        else []
    )

    user_scores = _min_max_normalize({r["product_id"]: r["score"] for r in user_recs})
    item_scores = _min_max_normalize({r["product_id"]: r["score"] for r in item_recs})
    item_anchors = {r["product_id"]: r["anchor_product_id"] for r in item_recs}

    interacted_ids = (
        set(int(pid) for pid in matrix.columns[matrix.loc[user_id] > 0])
        if (not matrix.empty and user_id in matrix.index)
        else set()
    )
    cf_candidates = (set(user_scores.keys()) | set(item_scores.keys())) - interacted_ids

    results: list[dict] = []

    if cf_candidates:
        for pid in cf_candidates:
            product = product_map.get(pid)
            if product is None:
                continue

            u_s = user_scores.get(pid, 0.0)
            i_s = item_scores.get(pid, 0.0)
            p_s = pop_norm.get(pid, 0.0)

            if strategy == "user_cf":
                blended = u_s
            elif strategy == "item_cf":
                blended = i_s
            else:
                blended = (
                    user_cf_weight * u_s
                    + item_cf_weight * i_s
                    + popularity_weight * p_s
                )

            if u_s > 0 and i_s > 0:
                anchor = product_map.get(item_anchors.get(pid, -1))
                anchor_name = getattr(anchor, "name", None)
                reason = (
                    f"Similar customers interacted with this and it matches {anchor_name}"
                    if anchor_name
                    else "Similar customers interacted with this and it matches your interests"
                )
                item_strategy = "hybrid_cf"
            elif u_s > 0:
                reason = "Similar customers interacted with this product"
                item_strategy = "user_cf"
            else:
                anchor = product_map.get(item_anchors.get(pid, -1))
                anchor_name = getattr(anchor, "name", None)
                reason = (
                    f"Similar to {anchor_name} that you interacted with"
                    if anchor_name
                    else "Similar to products you viewed"
                )
                item_strategy = "item_cf"

            results.append(
                {
                    "product": product,
                    "recommendation_score": round(blended, 4),
                    "strategy": item_strategy,
                    "is_fallback": False,
                    "reason": reason,
                    "breakdown": {
                        "user_cf": round(u_s, 4),
                        "item_cf": round(i_s, 4),
                        "popularity": round(p_s, 4),
                    },
                }
            )

        results.sort(
            key=lambda r: (r["recommendation_score"], r["product"].id),
            reverse=True,
        )

    # Recently viewed item-CF context when matrix CF candidates are empty/insufficient
    used_ids = {r["product"].id for r in results}
    recent_ids_set = set(recent_product_ids or [])
    if (
        len(results) < limit
        and recent_product_ids
        and strategy in {"hybrid", "item_cf"}
        and not matrix.empty
    ):
        for anchor_pid in recent_product_ids[:3]:
            if len(results) >= limit or anchor_pid not in matrix.columns:
                break
            anchor_prod = product_map.get(anchor_pid)
            for sim_entry in get_similar_items(matrix, anchor_pid, limit=limit):
                if len(results) >= limit:
                    break
                pid = sim_entry["product_id"]
                prod = product_map.get(pid)
                if (
                    prod is None
                    or pid in used_ids
                    or pid in interacted_ids
                    or pid in recent_ids_set
                ):
                    continue
                used_ids.add(pid)
                sim_val = round(float(sim_entry["similarity"]), 4)
                pop_val = round(pop_norm.get(pid, 0.0), 4)
                blended = (
                    sim_val
                    if strategy == "item_cf"
                    else round(item_cf_weight * sim_val + popularity_weight * pop_val, 4)
                )
                anchor_name = getattr(anchor_prod, "name", None)
                results.append(
                    {
                        "product": prod,
                        "recommendation_score": blended,
                        "strategy": "recent_browsing_item_cf",
                        "is_fallback": False,
                        "reason": (
                            f"Similar to {anchor_name} that you recently viewed"
                            if anchor_name
                            else "Similar to products you recently viewed"
                        ),
                        "breakdown": {
                            "user_cf": 0.0,
                            "item_cf": sim_val,
                            "popularity": pop_val,
                        },
                    }
                )

    # Cold-start / sparse-data backfill strictly from unseen active products
    used_ids = {r["product"].id for r in results}
    recent_ranks = recent_category_ranks or {}
    if len(results) < limit:
        remaining_unseen = [
            pid
            for pid in product_map
            if pid not in used_ids and pid not in interacted_ids
        ]

        def _fallback_key(pid: int) -> tuple[int, int, float, int]:
            cat = product_map[pid].category
            in_cat = 1 if cat in preferred_categories else 0
            recent_rank = recent_ranks.get(cat, 0)
            return (in_cat, recent_rank, raw_pop.get(pid, 0.0), pid)

        ordered_fallback = sorted(remaining_unseen, key=_fallback_key, reverse=True)

        for pid in ordered_fallback:
            if len(results) >= limit:
                break
            product = product_map[pid]
            in_pref_cat = product.category in preferred_categories
            from_recent_cat = recent_ranks.get(product.category, 0) > 0
            pop_score = round(pop_norm.get(pid, 0.0), 4)
            results.append(
                {
                    "product": product,
                    "recommendation_score": pop_score,
                    "strategy": (
                        "category_popularity_fallback"
                        if in_pref_cat
                        else "popularity_fallback"
                    ),
                    "is_fallback": True,
                    "reason": (
                        f"Matches your recently viewed category ({product.category})"
                        if from_recent_cat
                        else (
                            f"Popular in {product.category} (fallback recommendation)"
                            if in_pref_cat
                            else "Popular in the SmartReco AI catalog (cold-start fallback)"
                        )
                    ),
                    "breakdown": {
                        "user_cf": 0.0,
                        "item_cf": 0.0,
                        "popularity": pop_score,
                    },
                }
            )

    overall_strategy = (
        strategy
        if cf_candidates or any(not r["is_fallback"] for r in results)
        else (
            "category_popularity_fallback"
            if any(r["strategy"] == "category_popularity_fallback" for r in results)
            else "popularity_fallback"
        )
    )
    return results[:limit], overall_strategy


def recommend_hybrid(
    db: Session,
    *,
    user_id: int,
    limit: int = 10,
    similarity_method: str = "cosine",
    strategy: str = "hybrid",
    user_cf_weight: float = 0.55,
    item_cf_weight: float = 0.35,
    popularity_weight: float = 0.10,
) -> tuple[list[dict], str]:
    """Generate ranked recommendations with hybrid CF and explicit cold-start fallback."""
    raw_pop, product_map = get_popularity_scores(db)
    if not product_map:
        return [], "empty_catalog"

    matrix = build_user_item_matrix(db)
    recent_pairs = recently_viewed_repo.list_recent_product_categories(
        db, user_id=user_id, limit=10
    )
    recent_product_ids = [pid for pid, _cat in recent_pairs]
    recent_cats_ordered: list[str] = []
    for _pid, cat in recent_pairs:
        if cat not in recent_cats_ordered:
            recent_cats_ordered.append(cat)
    recent_category_ranks = {
        cat: len(recent_cats_ordered) - idx
        for idx, cat in enumerate(recent_cats_ordered)
    }

    preferred_categories = _get_user_top_categories(db, user_id) | set(
        recent_cats_ordered
    )

    return score_hybrid_from_matrix(
        matrix,
        user_id=user_id,
        product_map=product_map,
        raw_pop=raw_pop,
        preferred_categories=preferred_categories,
        recent_category_ranks=recent_category_ranks,
        recent_product_ids=recent_product_ids,
        limit=limit,
        similarity_method=similarity_method,
        strategy=strategy,
        user_cf_weight=user_cf_weight,
        item_cf_weight=item_cf_weight,
        popularity_weight=popularity_weight,
    )


def recommend_similar_products(
    db: Session,
    *,
    product_id: int,
    limit: int = 6,
) -> tuple[list[dict], str]:
    """Return item-CF similar products, with category/popularity cold-start fallback."""
    target = db.get(Product, product_id)
    if target is None or not target.is_active:
        raise LookupError("Product not found")

    raw_pop, product_map = get_popularity_scores(db)
    pop_norm = _min_max_normalize(raw_pop)
    matrix = build_user_item_matrix(db)

    item_sims = get_similar_items(matrix, product_id, limit=limit)
    results: list[dict] = []
    used_ids = {product_id}

    for entry in item_sims:
        pid = entry["product_id"]
        prod = product_map.get(pid)
        if prod is None or pid in used_ids:
            continue
        used_ids.add(pid)
        results.append(
            {
                "product": prod,
                "recommendation_score": round(entry["similarity"], 4),
                "strategy": "item_cf",
                "is_fallback": False,
                "reason": f"Customers who interacted with {target.name} also interacted with this",
                "breakdown": {
                    "user_cf": 0.0,
                    "item_cf": round(entry["similarity"], 4),
                    "popularity": round(pop_norm.get(pid, 0.0), 4),
                },
            }
        )

    if len(results) < limit:
        candidates = [pid for pid in product_map if pid not in used_ids]
        candidates.sort(
            key=lambda pid: (
                1 if product_map[pid].category == target.category else 0,
                raw_pop.get(pid, 0.0),
                pid,
            ),
            reverse=True,
        )
        for pid in candidates[: limit - len(results)]:
            prod = product_map[pid]
            same_cat = prod.category == target.category
            results.append(
                {
                    "product": prod,
                    "recommendation_score": round(pop_norm.get(pid, 0.0), 4),
                    "strategy": (
                        "category_popularity_fallback"
                        if same_cat
                        else "popularity_fallback"
                    ),
                    "is_fallback": True,
                    "reason": (
                        f"Popular in {target.category} (similar-product fallback)"
                        if same_cat
                        else "Popular in SmartReco AI catalog (cold-start fallback)"
                    ),
                    "breakdown": {
                        "user_cf": 0.0,
                        "item_cf": 0.0,
                        "popularity": round(pop_norm.get(pid, 0.0), 4),
                    },
                }
            )

    overall_strategy = (
        "item_cf"
        if any(not r["is_fallback"] for r in results)
        else "category_popularity_fallback"
    )
    return results, overall_strategy
