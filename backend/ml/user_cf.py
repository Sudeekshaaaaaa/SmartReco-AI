"""User-based collaborative filtering using cosine similarity or Pearson correlation."""

import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity


def compute_user_similarity_matrix(
    matrix: pd.DataFrame, *, method: str = "cosine"
) -> pd.DataFrame:
    """Compute a user-by-user similarity DataFrame without NaN propagation."""
    if matrix.empty or len(matrix.index) < 2:
        return pd.DataFrame(index=matrix.index, columns=matrix.index, data=0.0)

    values = matrix.to_numpy(dtype=float)

    if method == "pearson":
        # Mean-center strictly over interacted (non-zero) entries per user
        interacted_mask = values > 0
        counts = interacted_mask.sum(axis=1, keepdims=True)
        sums = np.where(interacted_mask, values, 0.0).sum(axis=1, keepdims=True)
        user_means = np.divide(sums, np.where(counts == 0, 1.0, counts))
        centered = np.where(interacted_mask, values - user_means, 0.0)
        norms = np.linalg.norm(centered, axis=1, keepdims=True)
        safe_centered = np.divide(
            centered,
            np.where(norms == 0, 1.0, norms),
        )
        sim_array = safe_centered @ safe_centered.T
        # Zero out rows/cols with zero variance across interacted items
        zero_var = norms.flatten() == 0
        sim_array[zero_var, :] = 0.0
        sim_array[:, zero_var] = 0.0
    else:
        sim_array = cosine_similarity(values)

    sim_array = np.nan_to_num(sim_array, nan=0.0)
    return pd.DataFrame(sim_array, index=matrix.index, columns=matrix.index)


def recommend_user_cf(
    matrix: pd.DataFrame,
    user_id: int,
    *,
    limit: int = 10,
    method: str = "cosine",
    exclude_interacted: bool = True,
) -> list[dict]:
    """Generate top-N product scores for a user via User-Based Collaborative Filtering."""
    if matrix.empty or user_id not in matrix.index:
        return []

    sim_df = compute_user_similarity_matrix(matrix, method=method)
    similar_users = sim_df.loc[user_id].drop(labels=[user_id], errors="ignore")
    similar_users = similar_users[similar_users > 0].sort_values(ascending=False)

    if similar_users.empty:
        return []

    target_row = matrix.loc[user_id]
    weighted_sums: dict[int, float] = {}
    sim_sums: dict[int, float] = {}
    supporter_counts: dict[int, int] = {}

    for neighbor_id, sim_score in similar_users.items():
        neighbor_row = matrix.loc[neighbor_id]
        for product_id, pref_score in neighbor_row.items():
            if pref_score <= 0:
                continue
            if exclude_interacted and target_row[product_id] > 0:
                continue

            pid = int(product_id)
            weighted_sums[pid] = weighted_sums.get(pid, 0.0) + float(sim_score) * float(pref_score)
            sim_sums[pid] = sim_sums.get(pid, 0.0) + abs(float(sim_score))
            supporter_counts[pid] = supporter_counts.get(pid, 0) + 1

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
                "supporting_users": supporter_counts[pid],
            }
        )

    scored.sort(key=lambda item: (item["score"], item["supporting_users"]), reverse=True)
    return scored[:limit]
