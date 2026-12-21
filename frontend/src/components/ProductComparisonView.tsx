import { useEffect, useState } from "react";
import {
  GitCompareArrows,
  Heart,
  ShoppingCart,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { compareProducts } from "../services/productService";
import type { Product, ProductCompareResponse } from "../types";
import { ProductImage } from "./ProductImage";
import { EmptyState } from "./ui/EmptyState";

interface ProductComparisonViewProps {
  compareIdsList: number[];
  wishlistIds: Set<number>;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onRemoveCompare: (productId: number) => void;
  onClearCompare: () => void;
  onExploreProducts: () => void;
}

export function ProductComparisonView({
  compareIdsList,
  wishlistIds,
  onSelectProduct,
  onAddToCart,
  onToggleWishlist,
  onRemoveCompare,
  onClearCompare,
  onExploreProducts,
}: ProductComparisonViewProps) {
  const [data, setData] = useState<ProductCompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (compareIdsList.length === 0) {
      return;
    }

    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await compareProducts(compareIdsList);
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load product comparison."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [compareIdsList]);

  const activeData = compareIdsList.length > 0 ? data : null;
  const activeError = compareIdsList.length > 0 ? error : "";

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SIDE-BY-SIDE SPECIFICATION CHECK</span>
          <h2>Product Comparison</h2>
          <p>
            Compare up to 4 products across price, ratings, brand, availability,
            and specifications ({compareIdsList.length}/4 selected).
          </p>
        </div>

        {compareIdsList.length > 0 && (
          <button
            type="button"
            className="product-delete-button"
            onClick={onClearCompare}
          >
            <Trash2 size={15} />
            Clear comparison
          </button>
        )}
      </div>

      {loading && <p className="muted-info">Loading product comparison...</p>}
      {activeError && <div className="form-message">{activeError}</div>}

      {!loading && !activeError && compareIdsList.length === 0 && (
        <EmptyState
          icon={<GitCompareArrows size={36} />}
          title="No products selected for comparison"
          description="Click Compare on up to 4 product cards in the catalogue to inspect specifications side by side."
          actionLabel="Explore products"
          onAction={onExploreProducts}
        />
      )}

      {!loading && !activeError && activeData && activeData.items.length > 0 && (
        <>
          {activeData.items.length === 1 && (
            <div className="toast-banner" style={{ marginBottom: 16 }}>
              Select at least 1 more product from Explore Products to compare
              differences side by side.
            </div>
          )}

          <div className="sr-compare-table-wrap">
            <table className="sr-compare-table">
              <thead>
                <tr>
                  <th className="sr-compare-attr-col">Attribute</th>
                  {activeData.items.map((item) => {
                    const p = item.product;
                    const isLowestPrice = activeData.lowest_price_product_id === p.id;
                    const isHighestRated = activeData.highest_rated_product_id === p.id;
                    return (
                      <th key={p.id} className="sr-compare-prod-col">
                        <div className="sr-compare-prod-head">
                          <button
                            type="button"
                            className="sr-compare-remove-btn"
                            onClick={() => onRemoveCompare(p.id)}
                            aria-label={`Remove ${p.name} from comparison`}
                            title="Remove from comparison"
                          >
                            <X size={14} />
                          </button>

                          <div
                            className="sr-compare-thumb product-clickable"
                            onClick={() => onSelectProduct(p)}
                          >
                            <ProductImage
                              src={p.image_url}
                              alt={p.name}
                              fallbackSize={42}
                            />
                          </div>

                          <div className="sr-compare-badges">
                            {isLowestPrice && (
                              <span className="sr-badge sr-order-status-confirmed">
                                Lowest Price
                              </span>
                            )}
                            {isHighestRated && (
                              <span className="sr-badge sr-payment-status-pending">
                                Top Rated
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            className="sr-compare-title-btn"
                            onClick={() => onSelectProduct(p)}
                          >
                            {p.name}
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {activeData.differences.map((row) => (
                  <tr
                    key={row.field}
                    className={row.has_difference ? "sr-compare-diff-row" : ""}
                  >
                    <th scope="row">
                      <div className="sr-compare-row-label">
                        <span>{row.label}</span>
                        {row.has_difference && (
                          <span className="sr-diff-pill">Differs</span>
                        )}
                      </div>
                    </th>
                    {activeData.items.map((item) => {
                      const val = row.values[item.product.id];
                      return (
                        <td key={item.product.id}>
                          {row.field === "average_rating" && val ? (
                            <span className="rating-pill">
                              <Star size={12} fill="currentColor" />
                              {val}
                            </span>
                          ) : row.field === "price" ? (
                            <div className="price-stack">
                              <strong>{val}</strong>
                              {item.mrp_price && (
                                <span className="original-price">
                                  ₹{Number(item.mrp_price).toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                          ) : val ? (
                            <span>{val}</span>
                          ) : (
                            <span className="muted-info">Unavailable</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                <tr>
                  <th scope="row">Specifications & Details</th>
                  {activeData.items.map((item) => (
                    <td key={item.product.id}>
                      {item.specification_highlights.length > 0 ? (
                        <ul className="sr-compare-spec-list">
                          {item.specification_highlights.map((spec, idx) => (
                            <li key={idx}>{spec}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="muted-info">Unavailable</span>
                      )}
                    </td>
                  ))}
                </tr>

                <tr>
                  <th scope="row">Actions</th>
                  {activeData.items.map((item) => {
                    const p = item.product;
                    const inWishlist = wishlistIds.has(p.id);
                    return (
                      <td key={p.id}>
                        <div className="product-actions">
                          <button
                            type="button"
                            className="product-edit-button"
                            disabled={p.stock <= 0}
                            onClick={() => onAddToCart(p)}
                          >
                            <ShoppingCart size={15} />
                            {p.stock > 0 ? "Add to cart" : "Out of stock"}
                          </button>
                          <button
                            type="button"
                            className={`product-cancel-button ${
                              inWishlist ? "wishlist-active" : ""
                            }`}
                            onClick={() => onToggleWishlist(p)}
                            aria-label={
                              inWishlist
                                ? `Remove ${p.name} from wishlist`
                                : `Add ${p.name} to wishlist`
                            }
                          >
                            <Heart
                              size={15}
                              fill={inWishlist ? "currentColor" : "none"}
                            />
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
