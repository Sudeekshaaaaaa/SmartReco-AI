import { useEffect, useState } from "react";
import { Heart, ShoppingCart, Sparkles } from "lucide-react";
import { getRecommendations } from "../services/recommendationService";
import type { Product, RecommendationItem } from "../types";
import { ProductImage } from "./ProductImage";
import { getOriginalPrice } from "../utils/pricing";

interface RecommendationsViewProps {
  wishlistIds: Set<number>;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
}

export function RecommendationsView({
  wishlistIds,
  onSelectProduct,
  onAddToCart,
  onToggleWishlist,
}: RecommendationsViewProps) {
  const [items, setItems] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [strategy, setStrategy] = useState<"hybrid" | "user_cf" | "item_cf">(
    "hybrid"
  );
  const [similarity, setSimilarity] = useState<"cosine" | "pearson">(
    "cosine"
  );

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await getRecommendations(12, strategy, similarity);
        setItems(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load recommendations."
        );
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [strategy, similarity]);

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">POWERED BY COLLABORATIVE FILTERING</span>
          <h2>Recommended for you</h2>
          <p>
            Hybrid personalized recommendations combining user-based CF,
            item-based CF, and transparent cold-start fallback.
          </p>
        </div>

        <div className="heading-actions">
          <select
            className="inline-select"
            value={strategy}
            onChange={(e) =>
              setStrategy(e.target.value as "hybrid" | "user_cf" | "item_cf")
            }
            aria-label="Recommendation strategy"
          >
            <option value="hybrid">Strategy: Hybrid CF</option>
            <option value="user_cf">Strategy: User-Based CF</option>
            <option value="item_cf">Strategy: Item-Based CF</option>
          </select>

          <select
            className="inline-select"
            value={similarity}
            onChange={(e) =>
              setSimilarity(e.target.value as "cosine" | "pearson")
            }
            aria-label="Similarity metric"
          >
            <option value="cosine">Similarity: Cosine</option>
            <option value="pearson">Similarity: Pearson</option>
          </select>
        </div>
      </div>

      {loading && <p className="muted-info">Finding products for you...</p>}
      {error && <div className="form-message">{error}</div>}

      {!loading && !error && items.length > 0 && (
        <div className="product-grid">
          {items.map((item) => {
            const inWishlist = wishlistIds.has(item.product.id);
            const discount = item.product.discount_percentage ?? 0;
            const originalPrice = getOriginalPrice(item.product.price, discount);
            return (
              <article className="product-card" key={item.product.id}>
                <div
                  className="product-image product-clickable"
                  onClick={() => onSelectProduct(item.product)}
                >
                  <ProductImage
                    src={item.product.image_url}
                    alt={item.product.name}
                    fallbackSize={48}
                  />
                  {discount > 0 && (
                    <span className="discount-badge">-{discount}%</span>
                  )}
                </div>

                <div className="product-details">
                  <div className="product-meta-row">
                    <span className="product-category">
                      {item.product.category}
                    </span>
                    <span
                      className={`strategy-badge ${
                        item.is_fallback ? "fallback" : "personalized"
                      }`}
                    >
                      {item.is_fallback ? "Fallback" : "Personalized CF"}
                    </span>
                  </div>

                  {item.product.brand && (
                    <span className="product-brand">{item.product.brand}</span>
                  )}

                  <h3
                    className="product-clickable"
                    onClick={() => onSelectProduct(item.product)}
                  >
                    {item.product.name}
                  </h3>
                  <p>{item.product.description}</p>

                  <div className="recommendation-meta">
                    <span className="recommendation-reason">{item.reason}</span>
                    <span className="recommendation-score">
                      Score: {item.recommendation_score.toFixed(4)}
                    </span>
                  </div>

                  <div className="product-card-footer">
                    <div className="price-stack">
                      <strong>
                        ₹{Number(item.product.price).toLocaleString("en-IN")}
                      </strong>
                      {originalPrice !== null && (
                        <span className="original-price">
                          ₹{originalPrice.toLocaleString("en-IN")}
                        </span>
                      )}
                    </div>
                    <span>
                      {item.product.stock > 0
                        ? `${item.product.stock} in stock`
                        : "Out of stock"}
                    </span>
                  </div>

                  <div className="product-actions">
                    <button
                      type="button"
                      className="product-edit-button"
                      disabled={item.product.stock <= 0}
                      onClick={() => onAddToCart(item.product)}
                    >
                      <ShoppingCart size={15} />
                      Add to cart
                    </button>

                    <button
                      type="button"
                      className={`product-cancel-button ${
                        inWishlist ? "wishlist-active" : ""
                      }`}
                      onClick={() => onToggleWishlist(item.product)}
                    >
                      <Heart
                        size={15}
                        fill={inWishlist ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="empty-state">
          <Sparkles size={36} />
          <h3>No active products available yet</h3>
          <p>Check back once products are added to the catalogue.</p>
        </div>
      )}
    </section>
  );
}
