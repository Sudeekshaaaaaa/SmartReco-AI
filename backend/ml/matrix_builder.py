"""User-item interaction matrix builder with configurable weights and time decay."""

from datetime import datetime, timezone

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models.interaction import Interaction
from backend.models.product import Product
from backend.models.review import Review
from backend.models.user import User

DEFAULT_INTERACTION_WEIGHTS: dict[str, float] = {
    "view": 1.0,
    "click": 2.0,
    "wishlist": 3.0,
    "cart": 4.0,
    "purchase": 5.0,
}


def compute_time_decay(
    created_at: datetime | None,
    *,
    reference_time: datetime,
    half_life_days: float | None = 30.0,
) -> float:
    """Compute exponential recency weight in (0, 1]."""
    if created_at is None or half_life_days is None or half_life_days <= 0:
        return 1.0

    ts = (
        created_at.replace(tzinfo=timezone.utc)
        if created_at.tzinfo is None
        else created_at.astimezone(timezone.utc)
    )
    age_days = max(0.0, (reference_time - ts).total_seconds() / 86400.0)
    return float(0.5 ** (age_days / half_life_days))


def build_user_item_matrix_from_records(
    records: list[dict],
    *,
    weights: dict[str, float] | None = None,
    half_life_days: float | None = 30.0,
    reference_time: datetime | None = None,
) -> pd.DataFrame:
    """Build a user-item preference matrix from normalized interaction dicts.

    Implicit signals (view, click, wishlist, cart, purchase) are time-decayed
    and summed per (user_id, product_id) with a log-damped cap per type so
    repeated views cannot overwhelm a purchase or explicit rating.
    Explicit ratings (1-5) use the latest rating value rather than summing.
    """
    if not records:
        return pd.DataFrame()

    ref_time = reference_time or datetime.now(timezone.utc)
    active_weights = weights or DEFAULT_INTERACTION_WEIGHTS

    implicit_scores: dict[tuple[int, int, str], float] = {}
    explicit_ratings: dict[tuple[int, int], tuple[datetime, float]] = {}

    for rec in records:
        uid = int(rec["user_id"])
        pid = int(rec["product_id"])
        itype = str(rec["interaction_type"])
        created_at = rec.get("created_at")

        if itype in {"rating", "review"} and rec.get("rating") is not None:
            ts = created_at or datetime.min.replace(tzinfo=timezone.utc)
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            prev = explicit_ratings.get((uid, pid))
            if prev is None or ts >= prev[0]:
                explicit_ratings[(uid, pid)] = (ts, float(rec["rating"]))
            continue

        base_weight = active_weights.get(itype, 0.0)
        if base_weight <= 0:
            continue

        decay = compute_time_decay(
            created_at, reference_time=ref_time, half_life_days=half_life_days
        )
        key = (uid, pid, itype)
        # Cap repeated same-type implicit events at 2x base weight
        current = implicit_scores.get(key, 0.0)
        implicit_scores[key] = min(base_weight * 2.0, current + base_weight * decay)

    combined: dict[tuple[int, int], float] = {}
    for (uid, pid, _itype), val in implicit_scores.items():
        combined[(uid, pid)] = combined.get((uid, pid), 0.0) + val

    for (uid, pid), (_ts, rating_val) in explicit_ratings.items():
        combined[(uid, pid)] = combined.get((uid, pid), 0.0) + rating_val

    if not combined:
        return pd.DataFrame()

    rows = [
        {"user_id": uid, "product_id": pid, "score": round(score, 6)}
        for (uid, pid), score in combined.items()
    ]
    df = pd.DataFrame(rows)
    matrix = df.pivot(index="user_id", columns="product_id", values="score").fillna(0.0)
    return matrix.astype(float)


def load_active_customer_interactions(db: Session) -> list[dict]:
    """Load active-customer interactions on active products, merged with reviews."""
    stmt = (
        select(
            Interaction.user_id,
            Interaction.product_id,
            Interaction.interaction_type,
            Interaction.rating,
            Interaction.created_at,
        )
        .join(User, Interaction.user_id == User.id)
        .join(Product, Interaction.product_id == Product.id)
        .where(
            User.is_active.is_(True),
            User.role == "customer",
            Product.is_active.is_(True),
        )
    )
    rows = db.execute(stmt).all()
    records = [
        {
            "user_id": uid,
            "product_id": pid,
            "interaction_type": itype,
            "rating": float(rating) if rating is not None else None,
            "created_at": created_at,
        }
        for uid, pid, itype, rating, created_at in rows
    ]

    # Include explicit reviews if any lack a mirrored rating interaction
    review_stmt = (
        select(
            Review.user_id,
            Review.product_id,
            Review.rating,
            Review.updated_at,
        )
        .join(User, Review.user_id == User.id)
        .join(Product, Review.product_id == Product.id)
        .where(
            User.is_active.is_(True),
            User.role == "customer",
            Product.is_active.is_(True),
        )
    )
    for uid, pid, rating, updated_at in db.execute(review_stmt).all():
        records.append(
            {
                "user_id": uid,
                "product_id": pid,
                "interaction_type": "rating",
                "rating": float(rating),
                "created_at": updated_at,
            }
        )

    return records


def build_user_item_matrix(
    db: Session,
    *,
    half_life_days: float | None = 30.0,
) -> pd.DataFrame:
    """Build the live user-item preference matrix from database records."""
    records = load_active_customer_interactions(db)
    return build_user_item_matrix_from_records(
        records, half_life_days=half_life_days
    )
