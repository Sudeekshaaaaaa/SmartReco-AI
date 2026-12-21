import { Heart, ShoppingCart, Trash2 } from "lucide-react";
import type { Product, WishlistItem } from "../types";
import { ProductImage } from "./ProductImage";
import { getOriginalPrice } from "../utils/pricing";

interface WishlistViewProps {
  items: WishlistItem[];
  loading: boolean;
  error: string;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onRemove: (productId: number) => void;
}

export function WishlistView({
  items,
  loading,
  error,
  onSelectProduct,
  onAddToCart,
  onRemove,
}: WishlistViewProps) {
  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SAVED ITEMS</span>
          <h2>Your wishlist</h2>
          <p>Products you saved for quick access and future purchases.</p>
        </div>
        <span className="product-count">{items.length} Saved</span>
      </div>

      {loading && <p className="muted-info">Loading wishlist...</p>}
      {error && <div className="form-message">{error}</div>}

      {!loading && !error && items.length === 0 && (
        <div className="empty-state">
          <Heart size={36} />
          <h3>Your wishlist is empty</h3>
          <p>
            Click the heart icon on any product to save it here.
          </p>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <div className="product-grid">
          {items.map((entry) => {
            const discount = entry.product.discount_percentage ?? 0;
            const originalPrice = getOriginalPrice(entry.product.price, discount);
            return (
            <article className="product-card" key={entry.id}>
              <div
                className="product-image product-clickable"
                onClick={() => onSelectProduct(entry.product)}
              >
                <ProductImage
                  src={entry.product.image_url}
                  alt={entry.product.name}
                  fallbackSize={48}
                />
                {discount > 0 && (
                  <span className="discount-badge">-{discount}%</span>
                )}
              </div>

              <div className="product-details">
                <span className="product-category">
                  {entry.product.category}
                </span>
                {entry.product.brand && (
                  <span className="product-brand">{entry.product.brand}</span>
                )}
                <h3
                  className="product-clickable"
                  onClick={() => onSelectProduct(entry.product)}
                >
                  {entry.product.name}
                </h3>
                <p>{entry.product.description}</p>

                <div className="product-card-footer">
                  <div className="price-stack">
                    <strong>
                      ₹{Number(entry.product.price).toLocaleString("en-IN")}
                    </strong>
                    {originalPrice !== null && (
                      <span className="original-price">
                        ₹{originalPrice.toLocaleString("en-IN")}
                      </span>
                    )}
                  </div>
                  <span>
                    {entry.product.stock > 0
                      ? `${entry.product.stock} in stock`
                      : "Out of stock"}
                  </span>
                </div>

                <div className="product-actions">
                  <button
                    type="button"
                    className="product-edit-button"
                    disabled={entry.product.stock <= 0}
                    onClick={() => onAddToCart(entry.product)}
                  >
                    <ShoppingCart size={15} />
                    Add to cart
                  </button>
                  <button
                    type="button"
                    className="product-delete-button"
                    onClick={() => onRemove(entry.product_id)}
                  >
                    <Trash2 size={15} />
                    Remove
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
