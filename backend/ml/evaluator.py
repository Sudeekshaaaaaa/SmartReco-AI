"""Offline recommendation evaluation with leak-free temporal holdout splitting."""

from collections import Counter
from datetime import datetime, timezone
import math

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.ml.hybrid_recommender import score_hybrid_from_matrix
from backend.ml.item_cf import compute_item_similarity_matrix
from backend.ml.matrix_builder import (
    DEFAULT_INTERACTION_WEIGHTS,
    build_user_item_matrix_from_records,
    load_active_customer_interactions,
)
from backend.models.product import Product


def _to_utc(dt: datetime | None) -> datetime:
    if dt is None:
        return datetime.min.replace(tzinfo=timezone.utc)
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def precision_at_k(recommended: list[int], relevant: set[int], k: int) -> float:
    if k <= 0 or not recommended:
        return 0.0
    top_k = recommended[:k]
    hits = sum(1 for item in top_k if item in relevant)
    return hits / len(top_k)


def recall_at_k(recommended: list[int], relevant: set[int], k: int) -> float:
    if not relevant or k <= 0:
        return 0.0
    top_k = recommended[:k]
    hits = sum(1 for item in top_k if item in relevant)
    return hits / len(relevant)


def f1_at_k(precision: float, recall: float) -> float:
    if precision + recall == 0:
        return 0.0
    return 2.0 * precision * recall / (precision + recall)


def average_precision_at_k(recommended: list[int], relevant: set[int], k: int) -> float:
    if not relevant or k <= 0:
        return 0.0
    hits = 0
    score_sum = 0.0
    for idx, pid in enumerate(recommended[:k], start=1):
        if pid in relevant:
            hits += 1
            score_sum += hits / idx
    return score_sum / min(len(relevant), k)


def ndcg_at_k(recommended: list[int], relevant: set[int], k: int) -> float:
    if not relevant or k <= 0:
        return 0.0
    dcg = 0.0
    for idx, pid in enumerate(recommended[:k], start=1):
        if pid in relevant:
            dcg += 1.0 / math.log2(idx + 1)

    ideal_hits = min(len(relevant), k)
    idcg = sum(1.0 / math.log2(idx + 1) for idx in range(1, ideal_hits + 1))
    return dcg / idcg if idcg > 0 else 0.0


def intra_list_diversity(
    recommended: list[int],
    item_sim_df,
    product_categories: dict[int, str],
) -> float:
    """Compute average pairwise dissimilarity (1 - cosine_sim), falling back to category diversity."""
    if len(recommended) < 2:
        return 0.0

    pair_dissimilarities: list[float] = []
    for i in range(len(recommended)):
        for j in range(i + 1, len(recommended)):
            p1, p2 = recommended[i], recommended[j]
            if (
                item_sim_df is not None
                and p1 in item_sim_df.index
                and p2 in item_sim_df.columns
            ):
                sim = float(item_sim_df.loc[p1, p2])
                pair_dissimilarities.append(max(0.0, 1.0 - sim))
            else:
                same_cat = product_categories.get(p1) == product_categories.get(p2)
                pair_dissimilarities.append(0.0 if same_cat else 1.0)

    return sum(pair_dissimilarities) / len(pair_dissimilarities)


def evaluate_models_from_records(
    records: list[dict],
    active_products: list[Product],
    *,
    k: int = 5,
    similarity_method: str = "cosine",
    evaluation_scope: str = "offline_records",
) -> dict:
    """Run leak-free temporal per-user holdout evaluation aligned with production serving."""
    product_map = {p.id: p for p in active_products}
    product_categories = {p.id: p.category for p in active_products}
    catalog_size = len(active_products)

    # Group distinct interacted products per user ordered by latest timestamp
    user_item_latest: dict[int, dict[int, datetime]] = {}
    for rec in records:
        uid = int(rec["user_id"])
        pid = int(rec["product_id"])
        if pid not in product_map:
            continue
        ts = _to_utc(rec.get("created_at"))
        user_map = user_item_latest.setdefault(uid, {})
        if pid not in user_map or ts > user_map[pid]:
            user_map[pid] = ts

    eligible_users = {
        uid: items for uid, items in user_item_latest.items() if len(items) >= 2
    }

    dataset_stats = {
        "total_interaction_records": len(records),
        "total_active_products": catalog_size,
        "users_with_interactions": len(user_item_latest),
        "eligible_users_min_2_items": len(eligible_users),
    }

    if len(eligible_users) < 2 or catalog_size < 2:
        return {
            "status": "insufficient_data",
            "evaluation_scope": evaluation_scope,
            "k": k,
            "message": (
                "At least 2 customers with 2+ distinct interacted products each "
                "are required for leak-free collaborative-filtering evaluation."
            ),
            "dataset": dataset_stats,
            "strategies": {},
        }

    # Hold out each eligible user's most recent product(s) and enforce temporal cutoff
    test_truth: dict[int, set[int]] = {}
    user_cutoff_ts: dict[int, datetime] = {}
    train_records: list[dict] = []

    for uid, pid_ts_map in eligible_users.items():
        ordered = sorted(pid_ts_map.items(), key=lambda pair: pair[1])
        holdout_count = max(1, len(ordered) // 5)
        holdout_slice = ordered[-holdout_count:]
        test_truth[uid] = {pid for pid, _ts in holdout_slice}
        user_cutoff_ts[uid] = holdout_slice[0][1]

    train_timestamps: list[datetime] = []
    for rec in records:
        uid = int(rec["user_id"])
        pid = int(rec["product_id"])
        if pid not in product_map:
            continue
        ts = _to_utc(rec.get("created_at"))
        if uid in test_truth and (pid in test_truth[uid] or ts >= user_cutoff_ts[uid]):
            continue
        train_records.append(rec)
        train_timestamps.append(ts)

    if not train_records:
        return {
            "status": "insufficient_data",
            "evaluation_scope": evaluation_scope,
            "k": k,
            "message": "Training split produced no records prior to holdout cutoff.",
            "dataset": dataset_stats,
            "strategies": {},
        }

    split_cutoff_ts = max(train_timestamps)
    train_matrix = build_user_item_matrix_from_records(
        train_records, reference_time=split_cutoff_ts
    )
    if train_matrix.empty:
        return {
            "status": "insufficient_data",
            "evaluation_scope": evaluation_scope,
            "k": k,
            "message": "Training split produced an empty user-item matrix.",
            "dataset": dataset_stats,
            "strategies": {},
        }

    # Compute training-only popularity and user category affinities without leakage
    raw_pop: dict[int, float] = {p.id: 0.0 for p in active_products}
    user_cat_counts: dict[int, Counter[str]] = {}
    for rec in train_records:
        uid = int(rec["user_id"])
        pid = int(rec["product_id"])
        itype = str(rec["interaction_type"])
        if itype in {"rating", "review"} and rec.get("rating") is not None:
            raw_pop[pid] += float(rec["rating"])
        else:
            raw_pop[pid] += DEFAULT_INTERACTION_WEIGHTS.get(itype, 1.0)
        cat = product_categories.get(pid)
        if cat:
            user_cat_counts.setdefault(uid, Counter())[cat] += 1

    pop_ranked = sorted(
        [p.id for p in active_products],
        key=lambda pid: (raw_pop.get(pid, 0.0), pid),
        reverse=True,
    )

    item_sim_df = compute_item_similarity_matrix(train_matrix)

    strategy_results: dict[str, dict] = {}
    for strategy_name in ("user_cf", "item_cf", "hybrid", "popularity_baseline"):
        p_list, r_list, f1_list, ap_list, ndcg_list, div_list = [], [], [], [], [], []
        all_recommended: set[int] = set()

        for uid, relevant in test_truth.items():
            train_interacted = (
                set(int(c) for c in train_matrix.columns[train_matrix.loc[uid] > 0])
                if uid in train_matrix.index
                else set()
            )
            preferred_categories = set(user_cat_counts.get(uid, Counter()).keys())

            if strategy_name in {"user_cf", "item_cf", "hybrid"}:
                scored_items, _overall = score_hybrid_from_matrix(
                    train_matrix,
                    user_id=uid,
                    product_map=product_map,
                    raw_pop=raw_pop,
                    preferred_categories=preferred_categories,
                    limit=k,
                    similarity_method=similarity_method,
                    strategy=strategy_name,
                )
                recs = [entry["product"].id for entry in scored_items]
            else:
                recs = [pid for pid in pop_ranked if pid not in train_interacted][:k]

            all_recommended.update(recs)
            prec = precision_at_k(recs, relevant, k)
            rec = recall_at_k(recs, relevant, k)
            p_list.append(prec)
            r_list.append(rec)
            f1_list.append(f1_at_k(prec, rec))
            ap_list.append(average_precision_at_k(recs, relevant, k))
            ndcg_list.append(ndcg_at_k(recs, relevant, k))
            div_list.append(intra_list_diversity(recs, item_sim_df, product_categories))

        n = max(1, len(test_truth))
        strategy_results[strategy_name] = {
            f"precision@{k}": round(sum(p_list) / n, 4),
            f"recall@{k}": round(sum(r_list) / n, 4),
            f"f1@{k}": round(sum(f1_list) / n, 4),
            f"map@{k}": round(sum(ap_list) / n, 4),
            f"ndcg@{k}": round(sum(ndcg_list) / n, 4),
            "coverage": round(len(all_recommended) / catalog_size, 4),
            "diversity": round(sum(div_list) / n, 4),
        }

    return {
        "status": "ok",
        "evaluation_scope": evaluation_scope,
        "k": k,
        "split_strategy": "temporal_per_user_holdout",
        "split_cutoff_timestamp": split_cutoff_ts.isoformat(),
        "evaluated_users": len(test_truth),
        "dataset": dataset_stats,
        "strategies": strategy_results,
    }


def evaluate_current_database(db: Session, *, k: int = 5) -> dict:
    """Evaluate collaborative filtering models strictly against live database records."""
    records = load_active_customer_interactions(db)
    active_products = list(
        db.scalars(select(Product).where(Product.is_active.is_(True))).all()
    )
    return evaluate_models_from_records(
        records,
        active_products,
        k=k,
        evaluation_scope="live_database",
    )
