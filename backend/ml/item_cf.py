"""Item-based collaborative filtering using cosine item-item similarity."""

import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity


def compute_item_similarity_matrix(matrix: pd.DataFrame) -> pd.DataFrame:
    """Compute a product-by-product cosine similarity DataFrame."""
    if matrix.empty or len(matrix.columns) < 2:
        return pd.DataFrame(index=matrix.columns, columns=matrix.columns, data=0.0)

    item_matrix = matrix.T.to_numpy(dtype=float)
    sim_array = np.nan_to_num(cosine_similarity(item_matrix), nan=0.0)
    return pd.DataFrame(sim_array, index=matrix.columns, columns=matrix.columns)


def recommend_item_cf(
    matrix: pd.DataFrame,
    user_id: int,
    *,
    limit: int = 10,
    exclude_interacted: bool = True,
) -> list[dict]:
    """Recommend items similar to products the target user has interacted with."""
    if matrix.empty or user_id not in matrix.index:
        return []

    target_row = matrix.loc[user_id]
    liked_items = target_row[target_row > 0]
    if liked_items.empty:
        return []

    item_sim = compute_item_similarity_matrix(matrix)
    weighted_sums: dict[int, float] = {}
    sim_sums: dict[int, float] = {}
    best_anchor: dict[int, tuple[float, int]] = {}

    for candidate_col in matrix.columns:
        candidate_id = int(candidate_col)
        if exclude_interacted and target_row[candidate_col] > 0:
            continue

        for anchor_col, user_pref in liked_items.items():
            anchor_id = int(anchor_col)
            if anchor_id == candidate_id:
                continue

            sim = float(item_sim.loc[candidate_col, anchor_col])
            if sim <= 0:
                continue

            contribution = sim * float(user_pref)
            weighted_sums[candidate_id] = weighted_sums.get(candidate_id, 0.0) + contribution
            sim_sums[candidate_id] = sim_sums.get(candidate_id, 0.0) + abs(sim)

            prev_best = best_anchor.get(candidate_id)
            if prev_best is None or contribution > prev_best[0]:
                best_anchor[candidate_id] = (contribution, anchor_id)

    if not weighted_sums:
        return []

    scored = []
    for pid, w_sum in weighted_sums.items():
        denom = sim_sums[pid]
        predicted = w_sum / denom if denom > 0 else 0.0
        scored.append(
            {
                "product_id": pid,
                "score": round(predicted, 6),
                "anchor_product_id": best_anchor[pid][1],
            }
        )

    scored.sort(key=lambda item: item["score"], reverse=True)
    return scored[:limit]


def get_similar_items(
    matrix: pd.DataFrame,
    product_id: int,
    *,
    limit: int = 6,
) -> list[dict]:
    """Return top-N products most similar to a given product_id."""
    if matrix.empty or product_id not in matrix.columns:
        return []

    item_sim = compute_item_similarity_matrix(matrix)
    sims = item_sim.loc[product_id].drop(labels=[product_id], errors="ignore")
    sims = sims[sims > 0].sort_values(ascending=False)

    return [
        {"product_id": int(pid), "similarity": round(float(score), 6)}
        for pid, score in sims.head(limit).items()
    ]
