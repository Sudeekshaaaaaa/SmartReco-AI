"""Deterministic, explainable suitability scoring engine for Decision Twin.

This module is pure and side-effect free: it never writes to the database and
never fabricates product specifications, ratings, reviews, or satisfaction
probabilities. Every output element is labeled with one of three evidence tiers:
  - verified_fact
  - inferred_match
  - insufficient_data
"""

from decimal import Decimal
import re
from typing import Any

from backend.models.product import Product
from backend.services.pricing_service import compute_mrp_from_price, quantize_money

EVIDENCE_VERIFIED = "verified_fact"
EVIDENCE_INFERRED = "inferred_match"
EVIDENCE_INSUFFICIENT = "insufficient_data"

METHODOLOGY_DISCLAIMER = (
    "This 0–100 suitability score is a deterministic, rule-based alignment indicator "
    "calculated solely from available catalogue facts and your stated requirements. "
    "It is NOT a scientifically validated probability of purchase satisfaction."
)

BASE_WEIGHTS: dict[str, float] = {
    "budget": 30.0,
    "usage": 20.0,
    "features": 25.0,
    "rating": 15.0,
    "preference": 10.0,
}

# Maps user-selectable priority labels to internal scoring dimensions.
PRIORITY_TO_DIMENSION: dict[str, str] = {
    "budget": "budget",
    "price": "budget",
    "value": "budget",
    "usage": "usage",
    "category": "usage",
    "features": "features",
    "feature": "features",
    "battery": "features",
    "battery life": "features",
    "microphone": "features",
    "mic": "features",
    "noise cancellation": "features",
    "rating": "rating",
    "ratings": "rating",
    "reviews": "rating",
    "quality": "rating",
    "brand": "preference",
    "preference": "preference",
}

# Conservative synonym groups for text-evidence matching against catalogue text.
FEATURE_SYNONYMS: dict[str, tuple[str, ...]] = {
    "wireless": ("wireless", "bluetooth", "cordless", "tws"),
    "bluetooth": ("bluetooth", "wireless", "tws"),
    "microphone": ("microphone", "mic", "voice", "calling", "calls", "headset"),
    "mic": ("mic", "microphone", "voice", "calling", "calls", "headset"),
    "noise cancellation": ("noise cancellation", "noise cancelling", "anc", "active noise"),
    "anc": ("anc", "noise cancellation", "noise cancelling"),
    "battery": ("battery", "battery life", "long battery", "mah", "hours", "rechargeable"),
    "battery life": ("battery life", "long battery", "battery", "hours", "playtime"),
    "fast charging": ("fast charging", "quick charge", "rapid charge", "usb-c"),
    "waterproof": ("waterproof", "water resistant", "ipx", "splash"),
    "fitness": ("fitness", "workout", "heart rate", "activity tracking", "step", "sports"),
    "gaming": ("gaming", "low latency", "rgb", "gamer"),
    "lightweight": ("lightweight", "compact", "portable", "slim"),
    "portable": ("portable", "compact", "lightweight", "travel"),
    "usb-c": ("usb-c", "type-c", "type c"),
}

# Broad intent keywords mapped to product category/text tokens for usage fit.
USAGE_KEYWORD_HINTS: dict[str, tuple[str, ...]] = {
    "online classes": ("headphone", "headset", "earbud", "mic", "microphone", "laptop", "webcam", "speaker", "audio", "wireless"),
    "meetings": ("headphone", "headset", "mic", "microphone", "laptop", "webcam", "audio", "wireless"),
    "work": ("laptop", "headphone", "keyboard", "mouse", "desk", "monitor", "bag", "watch", "office"),
    "study": ("laptop", "book", "headphone", "lamp", "desk", "tablet", "notebook"),
    "fitness": ("watch", "band", "fitness", "heart rate", "shoe", "gym", "yoga", "sports", "bottle", "tracker"),
    "workout": ("watch", "band", "fitness", "heart rate", "shoe", "gym", "sports", "wireless", "earbud"),
    "travel": ("portable", "battery", "backpack", "bag", "wireless", "headphone", "compact", "charger"),
    "music": ("headphone", "earbud", "speaker", "audio", "sound", "bluetooth", "wireless"),
    "gaming": ("gaming", "mouse", "keyboard", "headset", "laptop", "controller"),
    "home": ("home", "kitchen", "smart", "lamp", "speaker", "organizer", "appliance"),
}

_STOP_WORDS = {
    "i", "need", "want", "for", "with", "good", "best", "under", "below", "less",
    "than", "and", "the", "a", "an", "to", "in", "on", "of", "my", "me", "is", "are",
    "be", "that", "this", "it", "should", "must", "have", "looking", "buy", "product",
    "around", "about", "max", "maximum", "budget", "rs", "inr", "rupees", "please",
    "replace", "replacing", "upgrade", "from", "with", "or",
}


def _normalize_text(value: str | None) -> str:
    if not value:
        return ""
    cleaned = re.sub(r"[^a-z0-9\s\-+]", " ", value.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _tokenize(value: str | None) -> list[str]:
    norm = _normalize_text(value)
    if not norm:
        return []
    return [tok for tok in norm.split(" ") if len(tok) >= 2 and tok not in _STOP_WORDS]


def _product_corpus(product: Product) -> str:
    return _normalize_text(
        " ".join(
            part
            for part in (product.name, product.brand, product.category, product.description)
            if part
        )
    )


def compute_active_weights(priorities: list[str] | None = None) -> dict[str, float]:
    """Compute normalized dimension weights summing strictly to 100.0."""
    weights = dict(BASE_WEIGHTS)
    if not priorities:
        return weights

    boosted_dims: list[str] = []
    for item in priorities:
        dim = PRIORITY_TO_DIMENSION.get(_normalize_text(item))
        if dim and dim not in boosted_dims:
            boosted_dims.append(dim)

    if not boosted_dims:
        return weights

    # Apply a clear, bounded boost to the top priority (and smaller boost to secondary).
    for idx, dim in enumerate(boosted_dims[:2]):
        boost = 10.0 if idx == 0 else 5.0
        weights[dim] += boost

    total = sum(weights.values())
    normalized = {k: round((v / total) * 100.0, 2) for k, v in weights.items()}
    # Correct rounding drift so sum is exactly 100.00.
    drift = round(100.0 - sum(normalized.values()), 2)
    if drift != 0.0:
        first_key = boosted_dims[0]
        normalized[first_key] = round(normalized[first_key] + drift, 2)
    return normalized


def _match_feature(feature: str, corpus: str) -> tuple[bool, str | None]:
    """Check whether a requested feature is evidenced in catalogue text."""
    norm_feature = _normalize_text(feature)
    if not norm_feature or not corpus:
        return False, None

    candidates = FEATURE_SYNONYMS.get(norm_feature, (norm_feature,))
    for term in candidates:
        if term in corpus:
            return True, term

    # Fall back to matching all non-trivial tokens of a multi-word phrase.
    tokens = _tokenize(norm_feature)
    if tokens and all(tok in corpus for tok in tokens):
        return True, " ".join(tokens)
    return False, None


def _compute_budget_dimension(
    price: Decimal,
    max_budget: Decimal | None,
    weight: float,
) -> tuple[dict[str, Any], dict[str, Any]]:
    price_f = float(quantize_money(price))
    if max_budget is None:
        score = round(weight * 0.70, 2)
        analysis = {
            "product_price": price_f,
            "max_budget": None,
            "difference": None,
            "over_budget_pct": None,
            "within_budget": None,
            "evidence_status": EVIDENCE_INSUFFICIENT,
        }
        dim = {
            "key": "budget",
            "label": "Budget Compatibility",
            "score": score,
            "max_points": weight,
            "weight_pct": weight,
            "status": "neutral",
            "evidence_status": EVIDENCE_INSUFFICIENT,
            "explanation": (
                f"No maximum budget was specified. Catalogue price is ₹{price_f:,.2f}; "
                "a neutral baseline (70% of dimension weight) was applied."
            ),
        }
        return dim, analysis

    budget_f = float(quantize_money(max_budget))
    diff = round(budget_f - price_f, 2)  # positive = under budget, negative = over budget

    if price_f <= budget_f:
        ratio = 1.0
        over_pct = 0.0
        status = "strong"
        explanation = (
            f"Verified price ₹{price_f:,.2f} is within your ₹{budget_f:,.2f} budget "
            f"(₹{diff:,.2f} remaining)."
        )
    else:
        over_amt = price_f - budget_f
        over_pct = round((over_amt / budget_f) * 100.0, 2) if budget_f > 0 else 100.0
        if over_pct <= 10.0:
            ratio = 0.67
            status = "moderate"
        elif over_pct <= 25.0:
            ratio = 0.33
            status = "weak"
        elif over_pct <= 50.0:
            ratio = 0.13
            status = "poor"
        else:
            ratio = 0.0
            status = "poor"
        explanation = (
            f"Verified price ₹{price_f:,.2f} exceeds your ₹{budget_f:,.2f} budget "
            f"by ₹{over_amt:,.2f} ({over_pct:.1f}% over)."
        )

    analysis = {
        "product_price": price_f,
        "max_budget": budget_f,
        "difference": diff,
        "over_budget_pct": over_pct,
        "within_budget": price_f <= budget_f,
        "evidence_status": EVIDENCE_VERIFIED,
    }
    dim = {
        "key": "budget",
        "label": "Budget Compatibility",
        "score": round(weight * ratio, 2),
        "max_points": weight,
        "weight_pct": weight,
        "status": status,
        "evidence_status": EVIDENCE_INFERRED,
        "explanation": explanation,
    }
    return dim, analysis


def _compute_usage_dimension(
    product: Product,
    usage_text: str | None,
    weight: float,
) -> dict[str, Any]:
    norm_usage = _normalize_text(usage_text)
    if not norm_usage:
        return {
            "key": "usage",
            "label": "Category & Usage Fit",
            "score": round(weight * 0.70, 2),
            "max_points": weight,
            "weight_pct": weight,
            "status": "neutral",
            "evidence_status": EVIDENCE_INSUFFICIENT,
            "explanation": (
                "No intended usage description was provided; applied a neutral baseline "
                "(70% of dimension weight)."
            ),
        }

    corpus = _product_corpus(product)
    hint_tokens: set[str] = set()
    matched_intents: list[str] = []
    for phrase, hints in USAGE_KEYWORD_HINTS.items():
        if phrase in norm_usage:
            matched_intents.append(phrase)
            hint_tokens.update(hints)

    direct_tokens = set(_tokenize(usage_text))
    search_terms = direct_tokens | hint_tokens

    if not search_terms:
        return {
            "key": "usage",
            "label": "Category & Usage Fit",
            "score": round(weight * 0.65, 2),
            "max_points": weight,
            "weight_pct": weight,
            "status": "neutral",
            "evidence_status": EVIDENCE_INSUFFICIENT,
            "explanation": (
                "Usage text did not contain specific searchable terms; applied a neutral baseline."
            ),
        }

    matched_terms = sorted(t for t in search_terms if t in corpus)
    direct_hits = [t for t in direct_tokens if t in corpus]

    # Blend direct term hits and intent-hint matches conservatively.
    if direct_hits:
        direct_ratio = len(direct_hits) / max(1, len(direct_tokens))
    else:
        direct_ratio = 0.0

    hint_ratio = (
        len([t for t in hint_tokens if t in corpus]) / max(1, min(len(hint_tokens), 4))
        if hint_tokens
        else 0.0
    )
    ratio = min(1.0, max(direct_ratio, hint_ratio))

    if ratio >= 0.75:
        status = "strong"
    elif ratio >= 0.40:
        status = "moderate"
    else:
        status = "weak"

    if matched_terms:
        preview = ", ".join(matched_terms[:6])
        explanation = (
            f"Inferred usage overlap with catalogue text/category ({product.category}) "
            f"on terms: {preview}."
        )
    else:
        explanation = (
            f"No clear usage terms matched catalogue text for '{product.name}' "
            f"(category: {product.category})."
        )

    return {
        "key": "usage",
        "label": "Category & Usage Fit",
        "score": round(weight * ratio, 2),
        "max_points": weight,
        "weight_pct": weight,
        "status": status,
        "evidence_status": EVIDENCE_INFERRED,
        "explanation": explanation,
    }


def _compute_features_dimension(
    product: Product,
    required_features: list[str],
    weight: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    cleaned_features = [f.strip() for f in required_features if f and f.strip()]
    if not cleaned_features:
        dim = {
            "key": "features",
            "label": "Feature Matching",
            "score": round(weight * 0.70, 2),
            "max_points": weight,
            "weight_pct": weight,
            "status": "neutral",
            "evidence_status": EVIDENCE_INSUFFICIENT,
            "explanation": (
                "No specific required features were listed; applied a neutral baseline "
                "(70% of dimension weight)."
            ),
        }
        return dim, []

    corpus = _product_corpus(product)
    matches: list[dict[str, Any]] = []
    matched_count = 0

    for feat in cleaned_features:
        found, matched_term = _match_feature(feat, corpus)
        if found:
            matched_count += 1
            matches.append(
                {
                    "feature": feat,
                    "matched": True,
                    "matched_term": matched_term,
                    "evidence_status": EVIDENCE_INFERRED,
                    "note": f"Evidenced in catalogue text via '{matched_term}'.",
                }
            )
        else:
            matches.append(
                {
                    "feature": feat,
                    "matched": False,
                    "matched_term": None,
                    "evidence_status": EVIDENCE_INSUFFICIENT,
                    "note": "Not confirmed in catalogue description (may be unstated rather than absent).",
                }
            )

    ratio = matched_count / len(cleaned_features)
    if ratio >= 0.8:
        status = "strong"
    elif ratio >= 0.4:
        status = "moderate"
    else:
        status = "weak"

    dim = {
        "key": "features",
        "label": "Feature Matching",
        "score": round(weight * ratio, 2),
        "max_points": weight,
        "weight_pct": weight,
        "status": status,
        "evidence_status": EVIDENCE_INFERRED if matched_count > 0 else EVIDENCE_INSUFFICIENT,
        "explanation": (
            f"Matched {matched_count} of {len(cleaned_features)} requested feature(s) "
            "against catalogue text. Unmatched features are marked unverified, not assumed absent."
        ),
    }
    return dim, matches


def _compute_rating_dimension(
    stats: dict[str, float | int | None] | None,
    weight: float,
) -> dict[str, Any]:
    avg_rating = float(stats["average_rating"]) if stats and stats.get("average_rating") is not None else None
    review_count = int(stats["review_count"]) if stats and stats.get("review_count") is not None else 0

    if avg_rating is None or review_count <= 0:
        # Honest neutral baseline when zero ratings exist — never fabricate a rating.
        return {
            "key": "rating",
            "label": "Customer Rating Evidence",
            "score": round(weight * 0.50, 2),
            "max_points": weight,
            "weight_pct": weight,
            "status": "insufficient_data",
            "evidence_status": EVIDENCE_INSUFFICIENT,
            "explanation": (
                "No customer reviews or ratings exist in the database for this product. "
                "Applied a neutral 50% placeholder weight without inventing any rating."
            ),
        }

    base_ratio = max(0.0, min(1.0, avg_rating / 5.0))
    if review_count < 3:
        # Pull gently toward neutral when sample size is very small.
        confidence = review_count / 3.0
        ratio = round((base_ratio * confidence) + (0.50 * (1.0 - confidence)), 4)
        status = "insufficient_data"
        ev_status = EVIDENCE_INSUFFICIENT
        explanation = (
            f"Verified average rating is {avg_rating:.2f}/5 from only {review_count} "
            "rating(s) (low sample confidence)."
        )
    else:
        ratio = base_ratio
        status = "strong" if avg_rating >= 4.0 else ("moderate" if avg_rating >= 3.0 else "weak")
        ev_status = EVIDENCE_VERIFIED
        explanation = (
            f"Verified average rating is {avg_rating:.2f}/5 across {review_count} customer rating(s)."
        )

    return {
        "key": "rating",
        "label": "Customer Rating Evidence",
        "score": round(weight * ratio, 2),
        "max_points": weight,
        "weight_pct": weight,
        "status": status,
        "evidence_status": ev_status,
        "explanation": explanation,
    }


def _compute_preference_dimension(
    product: Product,
    preferred_brand: str | None,
    personal_affinity_score: float | None,
    weight: float,
) -> dict[str, Any]:
    brand_weight = weight * 0.60
    affinity_weight = weight * 0.40

    notes: list[str] = []
    ev_status = EVIDENCE_INFERRED

    if preferred_brand and preferred_brand.strip():
        pref_norm = _normalize_text(preferred_brand)
        prod_brand_norm = _normalize_text(product.brand)
        if not prod_brand_norm:
            brand_score = brand_weight * 0.50
            ev_status = EVIDENCE_INSUFFICIENT
            notes.append(
                f"Preferred brand '{preferred_brand.strip()}' could not be verified because "
                "catalogue brand metadata is missing."
            )
        elif pref_norm == prod_brand_norm or pref_norm in prod_brand_norm:
            brand_score = brand_weight
            notes.append(f"Brand '{product.brand}' matches your preference.")
        else:
            brand_score = 0.0
            notes.append(
                f"Brand '{product.brand}' does not match preferred brand '{preferred_brand.strip()}'."
            )
    else:
        brand_score = brand_weight * 0.70
        notes.append("No brand preference specified (neutral baseline applied).")

    if personal_affinity_score is not None:
        clamped = max(0.0, min(1.0, float(personal_affinity_score)))
        affinity_score = affinity_weight * clamped
        notes.append(
            f"Read-only personal affinity signal from recommendation history: {clamped:.2f}."
        )
    else:
        affinity_score = affinity_weight * 0.50
        notes.append("No prior personalized affinity signal available for this product.")

    total = round(brand_score + affinity_score, 2)
    ratio = total / weight if weight > 0 else 0.0
    status = "strong" if ratio >= 0.75 else ("moderate" if ratio >= 0.45 else "weak")

    return {
        "key": "preference",
        "label": "Personal Preference Alignment",
        "score": total,
        "max_points": weight,
        "weight_pct": weight,
        "status": status,
        "evidence_status": ev_status,
        "explanation": " ".join(notes),
    }


def score_product_suitability(
    *,
    product: Product,
    stats: dict[str, float | int | None] | None,
    max_budget: Decimal | None = None,
    usage_text: str | None = None,
    preferred_brand: str | None = None,
    required_features: list[str] | None = None,
    priorities: list[str] | None = None,
    personal_affinity_score: float | None = None,
) -> dict[str, Any]:
    """Compute a transparent, reproducible 0–100 suitability score for one product."""
    weights = compute_active_weights(priorities)
    price_dec = quantize_money(product.price)
    mrp_dec = compute_mrp_from_price(price_dec, int(product.discount_percentage or 0))

    budget_dim, budget_analysis = _compute_budget_dimension(
        price_dec, max_budget, weights["budget"]
    )
    budget_analysis["mrp"] = float(mrp_dec) if mrp_dec is not None else None
    budget_analysis["discount_percentage"] = int(product.discount_percentage or 0)

    usage_dim = _compute_usage_dimension(product, usage_text, weights["usage"])
    features_dim, feature_matches = _compute_features_dimension(
        product, required_features or [], weights["features"]
    )
    rating_dim = _compute_rating_dimension(stats, weights["rating"])
    preference_dim = _compute_preference_dimension(
        product, preferred_brand, personal_affinity_score, weights["preference"]
    )

    dimensions = [budget_dim, usage_dim, features_dim, rating_dim, preference_dim]
    total_score = round(
        max(0.0, min(100.0, sum(float(d["score"]) for d in dimensions))),
        2,
    )

    avg_rating = float(stats["average_rating"]) if stats and stats.get("average_rating") is not None else None
    review_count = int(stats["review_count"]) if stats and stats.get("review_count") is not None else 0
    interaction_count = int(stats["interaction_count"]) if stats and stats.get("interaction_count") is not None else 0

    return {
        "suitability_score": total_score,
        "weights": weights,
        "dimensions": dimensions,
        "budget_analysis": budget_analysis,
        "feature_matches": feature_matches,
        "facts": {
            "product_id": product.id,
            "name": product.name,
            "brand": product.brand,
            "category": product.category,
            "price": float(price_dec),
            "discount_percentage": int(product.discount_percentage or 0),
            "stock": int(product.stock),
            "is_active": bool(product.is_active),
            "description": product.description or "",
            "average_rating": avg_rating,
            "review_count": review_count,
            "interaction_count": interaction_count,
            "evidence_status": EVIDENCE_VERIFIED,
        },
        "methodology_note": METHODOLOGY_DISCLAIMER,
    }
