import { useState } from "react";
import {
  Clock,
  GitCompareArrows,
  Heart,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import type { Product, RecentlyViewedItem } from "../types";
import { getOriginalPrice } from "../utils/pricing";
import { ProductImage } from "./ProductImage";
import { EmptyState } from "./ui/EmptyState";

interface RecentlyViewedViewProps {
  items: RecentlyViewedItem[];
  total: number;
  page: number;
  totalPages: number;
  loading: boolean;
  error: string;
  wishlistIds: Set<number>;
  compareIds: Set<number>;
  onPageChange: (page: number) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
  onRemoveItem: (productId: number) => Promise<void>;
  onClearAll: () => Promise<void>;
  onExploreProducts: () => void;
}

export function RecentlyViewedView({
  items,
  total,
  page,
  totalPages,
  loading,
  error,
  wishlistIds,
  compareIds,
  onPageChange,
  onSelectProduct,
  onAddToCart,
  onToggleWishlist,
  onToggleCompare,
  onRemoveItem,
  onClearAll,
  onExploreProducts,
}: RecentlyViewedViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearAll();
      setConfirmClear(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">CUSTOMER BROWSING HISTORY</span>
          <h2>Recently Viewed Products</h2>
          <p>
            Chronological history of products you have inspected ({total}{" "}
            {total === 1 ? "item" : "items"}).
          </p>
        </div>

        {items.length > 0 && !confirmClear && (
          <button
            type="button"
            className="product-delete-button"
            onClick={() => setConfirmClear(true)}
          >
            <Trash2 size={15} />
            Clear history
          </button>
        )}
      </div>

      {confirmClear && (
        <div className="sr-confirm-bar" role="alertdialog" aria-label="Confirm clear browsing history">
          <span>
            Clear all recently viewed items? This removes your browsing history
            list without affecting your orders or wishlist.
          </span>
          <div className="sr-confirm-actions">
            <button
              type="button"
              className="product-delete-button"
              disabled={clearing}
              onClick={handleConfirmClear}
            >
              {clearing ? "Clearing..." : "Yes, clear all"}
            </button>
            <button
              type="button"
              className="product-cancel-button"
              disabled={clearing}
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {loading && <p className="muted-info">Loading browsing history...</p>}
      {error && <div className="form-message">{error}</div>}

      {!loading && !error && items.length > 0 && (
        <>
          <div className="product-grid">
            {items.map((entry) => {
              const product = entry.product;
              const inWishlist = wishlistIds.has(product.id);
              const inCompare = compareIds.has(product.id);
              const discount = product.discount_percentage ?? 0;
              const originalPrice = getOriginalPrice(product.price, discount);

              return (
                <article className="product-card" key={entry.product_id}>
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
                      fallbackSize={48}
                    />
                    {discount > 0 && (
                      <span className="discount-badge">-{discount}%</span>
                    )}
                  </div>

                  <div className="product-details">
                    <div className="product-meta-row">
                      <span className="product-category">
                        {product.category}
                      </span>
                      <span className="sr-history-time">
                        <Clock size={12} />{" "}
                        {new Date(entry.last_viewed_at).toLocaleDateString()} ·{" "}
                        {entry.view_count}×
                      </span>
                    </div>

                    {product.brand && (
                      <span className="product-brand">{product.brand}</span>
                    )}

                    <h3
                      className="product-clickable"
                      onClick={() => onSelectProduct(product)}
                    >
                      {product.name}
                    </h3>
                    <p>{product.description}</p>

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
                      <span>
                        {product.stock > 0
                          ? `${product.stock} in stock`
                          : "Out of stock"}
                      </span>
                    </div>

                    <div className="product-actions">
                      <button
                        type="button"
                        className="product-edit-button"
                        disabled={product.stock <= 0}
                        onClick={() => onAddToCart(product)}
                      >
                        <ShoppingCart size={15} />
                        Add to cart
                      </button>

                      <button
                        type="button"
                        className={`product-cancel-button ${
                          inWishlist ? "wishlist-active" : ""
                        }`}
                        onClick={() => onToggleWishlist(product)}
                        aria-label={
                          inWishlist
                            ? "Remove from wishlist"
                            : "Add to wishlist"
                        }
                      >
                        <Heart
                          size={15}
                          fill={inWishlist ? "currentColor" : "none"}
                        />
                      </button>

                      <button
                        type="button"
                        className={`product-cancel-button ${
                          inCompare ? "compare-active" : ""
                        }`}
                        onClick={() => onToggleCompare(product)}
                        aria-label={
                          inCompare
                            ? "Remove from comparison"
                            : "Add to comparison"
                        }
                        title="Compare product"
                      >
                        <GitCompareArrows size={15} />
                      </button>

                      <button
                        type="button"
                        className="product-delete-button"
                        onClick={() => onRemoveItem(entry.product_id)}
                        aria-label={`Remove ${product.name} from history`}
                        title="Remove from history"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <nav className="pagination-bar" aria-label="Recently viewed pagination">
              <button
                type="button"
                className="product-cancel-button"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="product-cancel-button"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          icon={<Clock size={36} />}
          title="No recently viewed products yet"
          description="Open any product in the catalogue to inspect specifications and build your browsing history."
          actionLabel="Explore products"
          onAction={onExploreProducts}
        />
      )}
    </section>
  );
}
