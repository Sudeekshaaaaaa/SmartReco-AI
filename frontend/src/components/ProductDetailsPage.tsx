import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  GitCompareArrows,
  Heart,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  Truck,
} from "lucide-react";
import { recordInteraction } from "../services/interactionService";
import { getSimilarProducts } from "../services/recommendationService";
import {
  deleteReview,
  getProductReviews,
  submitReview,
  updateReview,
} from "../services/reviewService";
import type {
  Product,
  ProductReviewsSummary,
  RecommendationItem,
  UserData,
} from "../types";
import { getOriginalPrice } from "../utils/pricing";
import { ProductImage } from "./ProductImage";

interface ProductDetailsPageProps {
  product: Product;
  user: UserData;
  inWishlist: boolean;
  inCompare?: boolean;
  onBack: () => void;
  onAddToCart: (product: Product, quantity: number) => Promise<void>;
  onBuyNow: (product: Product, quantity: number) => Promise<void>;
  onToggleWishlist: (product: Product) => Promise<void>;
  onToggleCompare?: (product: Product) => void;
  onSelectProduct: (product: Product) => void;
  onReviewChanged: () => void;
  onProductViewed?: () => void;
}

export function ProductDetailsPage({
  product,
  user,
  inWishlist,
  inCompare = false,
  onBack,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
  onToggleCompare,
  onSelectProduct,
  onReviewChanged,
  onProductViewed,
}: ProductDetailsPageProps) {
  const [quantity, setQuantity] = useState(1);
  const [reviewsData, setReviewsData] =
    useState<ProductReviewsSummary | null>(null);
  const [similarItems, setSimilarItems] = useState<RecommendationItem[]>([]);
  const [loadingExtras, setLoadingExtras] = useState(true);
  const [reviewsError, setReviewsError] = useState("");
  const [similarError, setSimilarError] = useState("");

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const isCustomer = user.role !== "admin";
  const onProductViewedRef = useRef(onProductViewed);
  useEffect(() => {
    onProductViewedRef.current = onProductViewed;
  }, [onProductViewed]);
  const myExistingReview = reviewsData?.reviews.find(
    (r) => r.user_id === user.id
  );

  const discount = product.discount_percentage ?? 0;
  const mrp = getOriginalPrice(product.price, discount);

  useEffect(() => {
    let active = true;
    if (isCustomer && product.is_active) {
      recordInteraction(product.id, "view")
        .then(() => {
          if (active) onProductViewedRef.current?.();
        })
        .catch(() => {});
    }

    const loadDetails = async () => {
      setLoadingExtras(true);
      setReviewsError("");
      setSimilarError("");
      try {
        const [revOutcome, simOutcome] = await Promise.allSettled([
          getProductReviews(product.id),
          getSimilarProducts(product.id, 4),
        ]);
        if (!active) return;

        if (revOutcome.status === "fulfilled") {
          setReviewsData(revOutcome.value);
          const mine = revOutcome.value.reviews.find(
            (r) => r.user_id === user.id
          );
          if (mine) {
            setRating(mine.rating);
            setComment(mine.comment || "");
          } else {
            setRating(5);
            setComment("");
          }
        } else {
          setReviewsError(
            revOutcome.reason instanceof Error
              ? revOutcome.reason.message
              : "Unable to load product reviews."
          );
        }

        if (simOutcome.status === "fulfilled") {
          setSimilarItems(simOutcome.value);
        } else {
          setSimilarError(
            simOutcome.reason instanceof Error
              ? simOutcome.reason.message
              : "Unable to load similar products."
          );
        }
      } finally {
        if (active) setLoadingExtras(false);
      }
    };

    loadDetails();
    return () => {
      active = false;
    };
  }, [product.id, product.is_active, user.id, isCustomer]);

  const handleReviewSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setReviewSaving(true);
    setReviewFeedback("");
    try {
      if (myExistingReview) {
        await updateReview(myExistingReview.id, rating, comment);
        setReviewFeedback("Review updated.");
      } else {
        await submitReview(product.id, rating, comment);
        setReviewFeedback("Review submitted.");
      }
      const updated = await getProductReviews(product.id);
      setReviewsData(updated);
      onReviewChanged();
    } catch (error) {
      setReviewFeedback(
        error instanceof Error ? error.message : "Unable to save review."
      );
    } finally {
      setReviewSaving(false);
    }
  };

  const handleDeleteReview = async (reviewId: number) => {
    setReviewSaving(true);
    setReviewFeedback("");
    try {
      await deleteReview(reviewId);
      const updated = await getProductReviews(product.id);
      setReviewsData(updated);
      setRating(5);
      setComment("");
      setReviewFeedback("Review removed.");
      onReviewChanged();
    } catch (error) {
      setReviewFeedback(
        error instanceof Error ? error.message : "Unable to delete review."
      );
    } finally {
      setReviewSaving(false);
    }
  };

  return (
    <section className="catalogue-section sr-pdp">
      <div className="sr-breadcrumb-bar">
        <button type="button" className="product-cancel-button" onClick={onBack}>
          <ArrowLeft size={16} />
          Back to catalogue
        </button>
        <span className="muted-caption">
          {product.category} {product.brand ? `· ${product.brand}` : ""}
        </span>
      </div>

      <div className="sr-pdp-hero">
        <div className="sr-pdp-media">
          <ProductImage
            src={product.image_url}
            alt={product.name}
            fallbackSize={72}
          />
          {discount > 0 && <span className="discount-badge">-{discount}%</span>}
        </div>

        <div className="sr-pdp-info">
          <div className="modal-badges-row">
            <span className="product-category">{product.category}</span>
            {product.brand && (
              <span className="product-brand-pill">{product.brand}</span>
            )}
            {reviewsData && reviewsData.average_rating !== null && (
              <span className="rating-pill">
                <Star size={13} fill="currentColor" />
                {reviewsData.average_rating.toFixed(1)} (
                {reviewsData.review_count} reviews)
              </span>
            )}
          </div>

          <h2>{product.name}</h2>
          <p className="modal-description">{product.description}</p>

          <div className="sr-pdp-price-box">
            <div className="price-stack">
              <strong className="sr-pdp-price">
                ₹{Number(product.price).toLocaleString("en-IN")}
              </strong>
              {mrp !== null && (
                <span className="original-price">
                  MRP ₹{mrp.toLocaleString("en-IN")}
                </span>
              )}
            </div>
            {mrp !== null && (
              <span className="sr-savings-pill">
                You save ₹
                {(mrp - Number(product.price)).toLocaleString("en-IN")} (
                {discount}% OFF)
              </span>
            )}
          </div>

          <div className="sr-pdp-guarantees">
            <span>
              <CheckCircle2 size={15} />
              {product.stock > 0
                ? `In stock (${product.stock} available)`
                : "Currently out of stock"}
            </span>
            <span>
              <Truck size={15} />
              Free delivery on orders ₹999+
            </span>
            <span>
              <ShieldCheck size={15} />
              Cash on Delivery & Verified Price Snapshot
            </span>
          </div>

          {isCustomer && product.is_active && (
            <div className="sr-pdp-actions">
              <div className="cart-qty-controls">
                <button
                  type="button"
                  className="product-cancel-button"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  className="product-cancel-button"
                  disabled={quantity >= product.stock}
                  onClick={() =>
                    setQuantity((q) => Math.min(product.stock, q + 1))
                  }
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="submit-button"
                disabled={product.stock <= 0 || busyAction}
                onClick={async () => {
                  setBusyAction(true);
                  try {
                    await onAddToCart(product, quantity);
                  } finally {
                    setBusyAction(false);
                  }
                }}
              >
                <ShoppingCart size={16} />
                {product.stock > 0 ? "Add to cart" : "Out of stock"}
              </button>

              <button
                type="button"
                className="sr-navy-button"
                disabled={product.stock <= 0 || busyAction}
                onClick={async () => {
                  setBusyAction(true);
                  try {
                    await onBuyNow(product, quantity);
                  } finally {
                    setBusyAction(false);
                  }
                }}
              >
                Buy now
              </button>

              <button
                type="button"
                className={`product-cancel-button ${
                  inWishlist ? "wishlist-active" : ""
                }`}
                onClick={() => onToggleWishlist(product)}
              >
                <Heart
                  size={16}
                  fill={inWishlist ? "currentColor" : "none"}
                />
                {inWishlist ? "Saved" : "Wishlist"}
              </button>

              {onToggleCompare && (
                <button
                  type="button"
                  className={`product-cancel-button ${
                    inCompare ? "compare-active" : ""
                  }`}
                  onClick={() => onToggleCompare(product)}
                >
                  <GitCompareArrows size={16} />
                  {inCompare ? "Comparing" : "Compare"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="modal-sections-grid" style={{ marginTop: 28 }}>
        <section className="modal-subpanel">
          <h3>Customer Ratings & Reviews</h3>

          {isCustomer && (
            <form className="review-form" onSubmit={handleReviewSubmit}>
              <div className="review-form-row">
                <label>
                  <span>Rating (1–5)</span>
                  <select
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                  >
                    {[5, 4, 3, 2, 1].map((val) => (
                      <option key={val} value={val}>
                        {val} ★
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share your thoughts on this product (optional)"
              />

              <div className="product-actions">
                <button
                  type="submit"
                  className="submit-button"
                  disabled={reviewSaving}
                >
                  {reviewSaving
                    ? "Saving..."
                    : myExistingReview
                      ? "Update review"
                      : "Submit review"}
                </button>

                {myExistingReview && (
                  <button
                    type="button"
                    className="product-delete-button"
                    disabled={reviewSaving}
                    onClick={() => handleDeleteReview(myExistingReview.id)}
                  >
                    <Trash2 size={14} />
                    Delete
                  </button>
                )}
              </div>

              {reviewFeedback && (
                <p className="inline-feedback">{reviewFeedback}</p>
              )}
            </form>
          )}

          {loadingExtras && <p className="muted-info">Loading reviews...</p>}
          {!loadingExtras && reviewsError && (
            <div className="form-message">{reviewsError}</div>
          )}
          {!loadingExtras &&
            !reviewsError &&
            reviewsData &&
            reviewsData.reviews.length === 0 && (
              <p className="muted-info">
                No reviews yet. Be the first to review!
              </p>
            )}
          {!loadingExtras && reviewsData && reviewsData.reviews.length > 0 && (
            <div className="reviews-list">
              {reviewsData.reviews.map((rev) => (
                <div key={rev.id} className="review-card">
                  <div className="review-card-top">
                    <strong>{rev.user_name || "Customer"}</strong>
                    <span className="rating-pill">
                      <Star size={12} fill="currentColor" />
                      {rev.rating}/5
                    </span>
                  </div>
                  {rev.comment && <p>{rev.comment}</p>}
                  <small>{new Date(rev.updated_at).toLocaleDateString()}</small>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="modal-subpanel">
          <h3>
            <Sparkles size={16} /> Similar Products (Item-Based CF)
          </h3>

          {loadingExtras && (
            <p className="muted-info">Finding similar products...</p>
          )}
          {!loadingExtras && similarError && (
            <div className="form-message">{similarError}</div>
          )}
          {!loadingExtras && !similarError && similarItems.length === 0 && (
            <p className="muted-info">No similar products available yet.</p>
          )}
          {!loadingExtras && similarItems.length > 0 && (
            <div className="similar-list">
              {similarItems.map((sim) => (
                <button
                  key={sim.product.id}
                  type="button"
                  className="similar-card"
                  onClick={() => {
                    if (isCustomer && sim.product.is_active) {
                      recordInteraction(sim.product.id, "click").catch(
                        () => {}
                      );
                    }
                    onSelectProduct(sim.product);
                  }}
                >
                  <div className="sr-similar-thumb">
                    <ProductImage
                      src={sim.product.image_url}
                      alt={sim.product.name}
                      fallbackSize={22}
                    />
                  </div>
                  <div>
                    <strong>{sim.product.name}</strong>
                    <span>
                      ₹{Number(sim.product.price).toLocaleString("en-IN")} ·{" "}
                      {sim.product.category}
                    </span>
                    <small>{sim.reason}</small>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
