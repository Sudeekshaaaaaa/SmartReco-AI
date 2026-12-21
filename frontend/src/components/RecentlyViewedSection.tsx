import { ArrowRight, Clock, Eye, X } from "lucide-react";
import type { Product, RecentlyViewedItem } from "../types";
import { ProductImage } from "./ProductImage";

interface RecentlyViewedSectionProps {
  items: RecentlyViewedItem[];
  total: number;
  loading: boolean;
  onSelectProduct: (product: Product) => void;
  onRemoveItem: (productId: number) => void;
  onViewAll: () => void;
}

export function RecentlyViewedSection({
  items,
  total,
  loading,
  onSelectProduct,
  onRemoveItem,
  onViewAll,
}: RecentlyViewedSectionProps) {
  if (!loading && items.length === 0) {
    return null;
  }

  const visibleItems = items.slice(0, 4);

  return (
    <section className="catalogue-section sr-dash-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">BROWSING HISTORY</span>
          <h2>
            <Clock
              size={18}
              style={{ verticalAlign: "text-bottom", marginRight: 6 }}
            />
            Recently Viewed
          </h2>
          <p>Pick up where you left off across your recently explored items.</p>
        </div>

        <button
          type="button"
          className="product-cancel-button"
          onClick={onViewAll}
        >
          View all ({total})
          <ArrowRight size={15} />
        </button>
      </div>

      {loading && items.length === 0 ? (
        <p className="muted-info">Loading browsing history...</p>
      ) : (
        <div className="sr-recent-strip">
          {visibleItems.map((entry) => (
            <article className="sr-recent-card" key={entry.product_id}>
              <button
                type="button"
                className="sr-recent-remove-btn"
                onClick={() => onRemoveItem(entry.product_id)}
                aria-label={`Remove ${entry.product.name} from recently viewed`}
                title="Remove from recently viewed"
              >
                <X size={14} />
              </button>

              <div
                className="sr-recent-thumb product-clickable"
                onClick={() => onSelectProduct(entry.product)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSelectProduct(entry.product);
                }}
              >
                <ProductImage
                  src={entry.product.image_url}
                  alt={entry.product.name}
                  fallbackSize={34}
                />
              </div>

              <div className="sr-recent-meta">
                <span className="product-category">
                  {entry.product.category}
                </span>
                <strong
                  className="product-clickable"
                  onClick={() => onSelectProduct(entry.product)}
                >
                  {entry.product.name}
                </strong>
                <div className="sr-recent-price-row">
                  <span>
                    ₹{Number(entry.product.price).toLocaleString("en-IN")}
                  </span>
                  <small>Viewed {entry.view_count}×</small>
                </div>
                <button
                  type="button"
                  className="product-cancel-button sr-recent-view-btn"
                  onClick={() => onSelectProduct(entry.product)}
                >
                  <Eye size={13} />
                  View
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
