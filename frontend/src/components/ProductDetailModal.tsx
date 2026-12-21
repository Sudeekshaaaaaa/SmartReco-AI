import { useEffect, useRef, useState } from "react";
import {
  GitCompareArrows,
  Heart,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { ProductImage } from "./ProductImage";
import { getOriginalPrice } from "../utils/pricing";
import type {
  Product,
  ProductReviewsSummary,
  RecommendationItem,
  UserData,
} from "../types";
import {
  deleteReview,
  getProductReviews,
  submitReview,
  updateReview,
} from "../services/reviewService";
import { getSimilarProducts } from "../services/recommendationService";
import { recordInteraction } from "../services/interactionService";

interface ProductDetailModalProps {
  product: Product;
  user: UserData;
  inWishlist: boolean;
  inCompare?: boolean;
  onClose: () => void;
  onOpenFullPage?: (product: Product) => void;
  onAddToCart: (product: Product, quantity: number) => Promise<void>;
  onToggleWishlist: (product: Product) => Promise<void>;
  onToggleCompare?: (product: Product) => void;
  onSelectProduct: (product: Product) => void;
  onReviewChanged: () => void;
  onProductViewed?: () => void;
}

export function ProductDetailModal({
  product,
  user,
  inWishlist,
  inCompare = false,
  onClose,
  onOpenFullPage,
  onAddToCart,
  onToggleWishlist,
  onToggleCompare,
  onSelectProduct,
  onReviewChanged,
  onProductViewed,
}: ProductDetailModalProps) {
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

  const isCustomer = user.role !== "admin";
  const onProductViewedRef = useRef(onProductViewed);
  useEffect(() => {
    onProductViewedRef.current = onProductViewed;
  }, [onProductViewed]);
  const myExistingReview = reviewsData?.reviews.find(
    (r) => r.user_id === user.id
  );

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
          getSimilarProducts(product.id, 3),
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
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close product details"
        >
          <X size={20} />
        </button>

        <div className="modal-hero">
          <div className="modal-image">
            <ProductImage
              src={product.image_url}
              alt={product.name}
              fallbackSize={56}
            />
          </div>

          <div className="modal-summary">
            <div className="modal-badges-row">
              <span className="product-category">{product.category}</span>
              {product.brand && (
                <span className="product-brand-pill">{product.brand}</span>
              )}
              {(product.discount_percentage ?? 0) > 0 && (
                <span className="discount-inline-pill">
                  {product.discount_percentage}% OFF
                </span>
              )}
            </div>
            <h2>{product.name}</h2>
            <p className="modal-description">{product.description}</p>

            <div className="modal-price-row">
              <div className="price-stack">
                <strong>
                  ₹{Number(product.price).toLocaleString("en-IN")}
                </strong>
                {(() => {
                  const mrp = getOriginalPrice(
                    product.price,
                    product.discount_percentage
                  );
                  return mrp !== null ? (
                    <span className="original-price">
                      ₹{mrp.toLocaleString("en-IN")}
                    </span>
                  ) : null;
                })()}
              </div>
              <span>
                {product.stock > 0
                  ? `${product.stock} available in stock`
                  : "Out of stock"}
              </span>
              {reviewsData && reviewsData.average_rating !== null && (
                <span className="rating-pill">
                  <Star size={13} fill="currentColor" />
                  {reviewsData.average_rating.toFixed(1)} (
                  {reviewsData.review_count} reviews)
                </span>
              )}
            </div>

            {isCustomer && product.is_active && (
              <div className="modal-actions">
                <label className="qty-input-wrap">
                  <span>Qty</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, product.stock)}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(Math.max(1, Number(e.target.value) || 1))
                    }
                    disabled={product.stock <= 0}
                  />
                </label>

                <button
                  type="button"
                  className="submit-button"
                  disabled={product.stock <= 0}
                  onClick={() => onAddToCart(product, quantity)}
                >
                  <ShoppingCart size={16} />
                  Add to cart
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

                {onOpenFullPage && (
                  <button
                    type="button"
                    className="product-cancel-button"
                    onClick={() => onOpenFullPage(product)}
                  >
                    Full details page
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="modal-sections-grid">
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

            {!loadingExtras &&
              reviewsData &&
              reviewsData.reviews.length > 0 && (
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
                      <small>
                        {new Date(rev.updated_at).toLocaleDateString()}
                      </small>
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
                        recordInteraction(sim.product.id, "click").catch(() => {});
                      }
                      onSelectProduct(sim.product);
                    }}
                  >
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
      </div>
    </div>
  );
}
