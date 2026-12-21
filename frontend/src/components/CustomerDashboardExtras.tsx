import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  Heart,
  ShoppingCart,
  Sparkles,
  Star,
  Tag,
} from "lucide-react";
import {
  getInteractionSummary,
  getMyInteractions,
} from "../services/interactionService";
import { getPaginatedCatalog } from "../services/productService";
import { getRecommendations } from "../services/recommendationService";
import type {
  InteractionRecord,
  InteractionSummary,
  Product,
  RecommendationItem,
} from "../types";
import { getOriginalPrice } from "../utils/pricing";
import { ProductImage } from "./ProductImage";
import type { AppPage } from "./Sidebar";

interface PersonalizedRecommendationsStripProps {
  wishlistIds: Set<number>;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onViewAll: () => void;
  onRecommendedIdsLoaded?: (ids: number[]) => void;
}

export function PersonalizedRecommendationsStrip({
  wishlistIds,
  onSelectProduct,
  onAddToCart,
  onToggleWishlist,
  onViewAll,
  onRecommendedIdsLoaded,
}: PersonalizedRecommendationsStripProps) {
  const [items, setItems] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getRecommendations(4, "hybrid", "cosine")
      .then((res) => {
        if (cancelled) return;
        const safeItems = Array.isArray(res) ? res : [];
        setItems(safeItems);
        onRecommendedIdsLoaded?.(safeItems.map((entry) => entry.product.id));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load personalized recommendations."
          );
          onRecommendedIdsLoaded?.([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [onRecommendedIdsLoaded]);

  if (!loading && !error && items.length === 0) {
    return null;
  }

  return (
    <section className="catalogue-section sr-dash-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">AI-POWERED PICKS</span>
          <h2>Personalized Recommendations</h2>
          <p>
            Curated using hybrid collaborative filtering from live store data.
          </p>
        </div>

        <button
          type="button"
          className="product-cancel-button"
          onClick={onViewAll}
        >
          View all picks
          <ArrowRight size={15} />
        </button>
      </div>

      {loading && (
        <div className="sr-rec-grid" aria-busy="true">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="skeleton-card">
              <div className="skeleton-block skeleton-image" />
              <div className="skeleton-body">
                <div className="skeleton-block skeleton-line short" />
                <div className="skeleton-block skeleton-line" />
                <div className="skeleton-block skeleton-button" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && error && <div className="form-message">{error}</div>}

      {!loading && !error && items.length > 0 && (
        <div className="sr-rec-grid">
          {items.slice(0, 4).map((item) => {
            const product = item.product;
            const inWishlist = wishlistIds.has(product.id);
            const discount = product.discount_percentage ?? 0;
            const originalPrice = getOriginalPrice(product.price, discount);

            return (
              <article className="product-card sr-compact-card" key={product.id}>
                <div
                  className="product-image product-clickable"
                  onClick={() => onSelectProduct(product)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onSelectProduct(product);
                  }}
                >
                  <ProductImage
                    src={product.image_url}
                    alt={product.name}
                    fallbackSize={40}
                  />
                  {discount > 0 && (
                    <span className="discount-badge">-{discount}%</span>
                  )}
                </div>

                <div className="product-details">
                  <div className="product-meta-row">
                    <span className="product-category">{product.category}</span>
                    {product.average_rating !== null &&
                      product.average_rating !== undefined && (
                        <span className="rating-pill">
                          <Star size={11} fill="currentColor" />
                          {product.average_rating.toFixed(1)}
                        </span>
                      )}
                  </div>

                  <h3
                    className="product-clickable"
                    onClick={() => onSelectProduct(product)}
                  >
                    {product.name}
                  </h3>

                  <div className="product-card-footer">
                    <div className="price-stack">
                      <strong>
                        ₹{Number(product.price).toLocaleString("en-IN")}
                      </strong>
                      {originalPrice !== null && (
                        <span className="original-price">
                          ₹{originalPrice.toLocaleString("en-IN")}
                        </span>
                      )}
                    </div>
                    <span
                      className={`strategy-badge ${
                        item.is_fallback ? "fallback" : "personalized"
                      }`}
                    >
                      {item.is_fallback ? "Popular" : "AI Pick"}
                    </span>
                  </div>

                  <div className="product-actions">
                    <button
                      type="button"
                      className="product-edit-button sr-btn-flex"
                      disabled={product.stock <= 0}
                      onClick={() => onAddToCart(product)}
                    >
                      <ShoppingCart size={14} />
                      {product.stock > 0 ? "Add to Cart" : "Out of stock"}
                    </button>

                    <button
                      type="button"
                      className={`product-cancel-button ${
                        inWishlist ? "wishlist-active" : ""
                      }`}
                      onClick={() => onToggleWishlist(product)}
                      aria-label={
                        inWishlist
                          ? `Remove ${product.name} from wishlist`
                          : `Save ${product.name} to wishlist`
                      }
                    >
                      <Heart
                        size={14}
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
    </section>
  );
}

interface CustomerDashboardPanelsProps {
  onSelectProduct: (product: Product) => void;
  onNavigate: (page: AppPage) => void;
}

export function CustomerDashboardPanels({
  onSelectProduct,
  onNavigate,
}: CustomerDashboardPanelsProps) {
  const [summary, setSummary] = useState<InteractionSummary | null>(null);
  const [recentEvents, setRecentEvents] = useState<InteractionRecord[]>([]);
  const [offers, setOffers] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getInteractionSummary().catch(() => null),
      getMyInteractions().catch(() => []),
      getPaginatedCatalog({
        sort_by: "popularity",
        page: 1,
        page_size: 20,
      }).catch(() => null),
    ])
      .then(([sumRes, histRes, catalogRes]) => {
        if (cancelled) return;
        if (sumRes && typeof sumRes.total_interactions === "number") {
          setSummary(sumRes);
        }
        if (Array.isArray(histRes)) {
          setRecentEvents(histRes.slice(0, 4));
        }
        if (catalogRes && Array.isArray(catalogRes.items)) {
          const discounted = catalogRes.items
            .filter((p) => (p.discount_percentage ?? 0) > 0 && p.is_active)
            .sort(
              (a, b) =>
                (b.discount_percentage ?? 0) - (a.discount_percentage ?? 0)
            )
            .slice(0, 3);
          setOffers(discounted);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="sr-bottom-grid" aria-label="Activity, offers, and assistant">
      {/* Your Activity */}
      <article className="sr-panel-card">
        <div className="sr-panel-head">
          <div className="sr-panel-title">
            <span className="sr-panel-icon">
              <Activity size={17} />
            </span>
            <div>
              <h3>Your Activity</h3>
              <span>Live interaction summary</span>
            </div>
          </div>
          <button
            type="button"
            className="auth-text-link strong"
            onClick={() => onNavigate("Analytics")}
          >
            Insights
          </button>
        </div>

        {loading ? (
          <p className="muted-info">Loading activity...</p>
        ) : summary && summary.total_interactions > 0 ? (
          <>
            <div className="sr-mini-stat-row">
              <div>
                <strong>{summary.total_interactions}</strong>
                <span>Total events</span>
              </div>
              <div>
                <strong>{summary.by_type?.view || 0}</strong>
                <span>Views</span>
              </div>
              <div>
                <strong>{summary.by_type?.purchase || 0}</strong>
                <span>Purchases</span>
              </div>
            </div>

            {recentEvents.length > 0 && (
              <ul className="sr-activity-list">
                {recentEvents.map((ev) => (
                  <li key={ev.id}>
                    <span className="sr-activity-pill">
                      {ev.interaction_type}
                    </span>
                    <span className="sr-activity-name">
                      {ev.product_name || `Product #${ev.product_id}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="sr-panel-empty">
            <p>Browse or save products to build your activity profile.</p>
            <button
              type="button"
              className="product-cancel-button"
              onClick={() => onNavigate("Products")}
            >
              Browse products
            </button>
          </div>
        )}
      </article>

      {/* Special Offers (Real discounted DB items only) */}
      <article className="sr-panel-card">
        <div className="sr-panel-head">
          <div className="sr-panel-title">
            <span className="sr-panel-icon">
              <Tag size={17} />
            </span>
            <div>
              <h3>Special Offers</h3>
              <span>Active catalogue discounts</span>
            </div>
          </div>
          <button
            type="button"
            className="auth-text-link strong"
            onClick={() => onNavigate("Products")}
          >
            View all
          </button>
        </div>

        {loading ? (
          <p className="muted-info">Checking live offers...</p>
        ) : offers.length > 0 ? (
          <ul className="sr-offer-list">
            {offers.map((prod) => (
              <li key={prod.id}>
                <button
                  type="button"
                  className="sr-offer-item"
                  onClick={() => onSelectProduct(prod)}
                >
                  <div className="sr-offer-thumb">
                    <ProductImage
                      src={prod.image_url}
                      alt={prod.name}
                      fallbackSize={20}
                    />
                  </div>
                  <div className="sr-offer-meta">
                    <strong>{prod.name}</strong>
                    <span>
                      ₹{Number(prod.price).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <span className="sr-offer-discount">
                    -{prod.discount_percentage}%
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="sr-panel-empty">
            <p>No active promotional discounts right now.</p>
          </div>
        )}
      </article>

      {/* AI Shopping Assistant */}
      <article className="sr-panel-card sr-assistant-promo">
        <div className="sr-panel-head">
          <div className="sr-panel-title">
            <span className="sr-panel-icon emerald">
              <Bot size={18} />
            </span>
            <div>
              <h3>AI Shopping Assistant</h3>
              <span>Smart catalog &amp; CF guide</span>
            </div>
          </div>
        </div>

        <p className="sr-assistant-copy">
          Ask for personalized picks, top discounts, or search across categories
          using live SmartReco AI recommendations.
        </p>

        <div className="sr-assistant-chips">
          <button
            type="button"
            onClick={() => onNavigate("AIAssistant")}
          >
            <Sparkles size={13} />
            Best picks for me
          </button>
          <button
            type="button"
            onClick={() => onNavigate("Compare")}
          >
            Compare products
          </button>
        </div>

        <button
          type="button"
          className="submit-button sr-assistant-cta"
          onClick={() => onNavigate("AIAssistant")}
        >
          Open AI Assistant
          <ArrowRight size={15} />
        </button>
      </article>
    </section>
  );
}
