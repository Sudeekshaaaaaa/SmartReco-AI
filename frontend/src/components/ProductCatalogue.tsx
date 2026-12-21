import {
  GitCompareArrows,
  Heart,
  ShoppingBag,
  ShoppingCart,
  Star,
} from "lucide-react";
import type { Product, UserData } from "../types";
import { getOriginalPrice } from "../utils/pricing";
import { ProductImage } from "./ProductImage";
import { EmptyState } from "./ui/EmptyState";
import { ProductGridSkeleton } from "./ui/LoadingSkeleton";

export type ProductSortBy =
  | "newest"
  | "price_asc"
  | "price_desc"
  | "popularity"
  | "rating";

interface ProductCatalogueProps {
  user: UserData | null;
  products: Product[];
  categories: string[];
  loading: boolean;
  error: string;
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  selectedCategory: string;
  setSelectedCategory: (value: string) => void;
  sortBy: ProductSortBy;
  setSortBy: (value: ProductSortBy) => void;
  inStockOnly?: boolean;
  onInStockOnlyChange?: (value: boolean) => void;
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  wishlistIds: Set<number>;
  compareIds?: Set<number>;
  onSelectProduct: (product: Product) => void;
  onToggleWishlist?: (product: Product) => void;
  onToggleCompare?: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
  onEditProduct?: (product: Product) => void;
  onDeactivateProduct?: (product: Product) => void;
  onReactivateProduct?: (product: Product) => void;
}

function buildPageWindow(current: number, total: number): Array<number | "..."> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "..."> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("...");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("...");
  pages.push(total);
  return pages;
}

export function ProductCatalogue({
  user,
  products,
  categories,
  loading,
  error,
  searchTerm,
  setSearchTerm,
  selectedCategory,
  setSelectedCategory,
  sortBy,
  setSortBy,
  inStockOnly,
  onInStockOnlyChange,
  page,
  totalPages,
  onPageChange,
  wishlistIds,
  compareIds,
  onSelectProduct,
  onToggleWishlist,
  onToggleCompare,
  onAddToCart,
  onEditProduct,
  onDeactivateProduct,
  onReactivateProduct,
}: ProductCatalogueProps) {
  const isAdmin = user?.role === "admin";
  const pageWindow = buildPageWindow(page, totalPages);

  return (
    <>
      <div
        className={`catalogue-controls ${
          onInStockOnlyChange
            ? "catalogue-controls-stock"
            : "catalogue-controls-extended"
        }`}
      >
        <input
          type="search"
          placeholder="Search products by name, category, or description..."
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
        />

        <select
          value={selectedCategory}
          onChange={(event) => setSelectedCategory(event.target.value)}
          aria-label="Filter by category"
        >
          <option value="All">All categories</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(event) =>
            setSortBy(event.target.value as ProductSortBy)
          }
          aria-label="Sort products"
        >
          <option value="newest">Sort: Newest</option>
          <option value="popularity">Sort: Popularity</option>
          <option value="rating">Sort: Highest rated</option>
          <option value="price_asc">Sort: Price low to high</option>
          <option value="price_desc">Sort: Price high to low</option>
        </select>

        {onInStockOnlyChange && (
          <label className="checkbox-pill stock-filter-toggle">
            <input
              type="checkbox"
              checked={Boolean(inStockOnly)}
              onChange={(event) => onInStockOnlyChange(event.target.checked)}
            />
            In stock only
          </label>
        )}
      </div>

      {loading && <ProductGridSkeleton count={6} />}

      {error && <div className="form-message">{error}</div>}

      {!loading && !error && (
        <>
          <div className="product-grid">
            {products.map((product) => {
              const inWishlist = wishlistIds.has(product.id);
              const discount = product.discount_percentage ?? 0;
              const originalPrice = getOriginalPrice(product.price, discount);

              return (
                <article
                  className={`product-card ${
                    !product.is_active ? "product-card-inactive" : ""
                  }`}
                  key={product.id}
                >
                  <div
                    className="product-image product-clickable"
                    onClick={() => onSelectProduct(product)}
                    role="button"
                    tabIndex={0}
                    aria-label={`View details for ${product.name}`}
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
                      {!product.is_active && (
                        <span className="status-pill inactive">Inactive</span>
                      )}
                      {product.average_rating !== null &&
                        product.average_rating !== undefined && (
                          <span className="rating-pill">
                            <Star size={12} fill="currentColor" />
                            {product.average_rating.toFixed(1)} (
                            {product.review_count || 0})
                          </span>
                        )}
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

                    {!isAdmin && product.is_active && (
                      <div className="product-actions">
                        <button
                          type="button"
                          className="product-edit-button"
                          disabled={product.stock <= 0}
                          onClick={() => onAddToCart?.(product)}
                        >
                          <ShoppingCart size={15} />
                          {product.stock > 0 ? "Add to cart" : "Out of stock"}
                        </button>

                        <button
                          type="button"
                          className={`product-cancel-button ${
                            inWishlist ? "wishlist-active" : ""
                          }`}
                          onClick={() => onToggleWishlist?.(product)}
                          title={
                            inWishlist
                              ? "Remove from wishlist"
                              : "Add to wishlist"
                          }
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

                        {onToggleCompare && (
                          <button
                            type="button"
                            className={`product-cancel-button ${
                              compareIds?.has(product.id) ? "compare-active" : ""
                            }`}
                            onClick={() => onToggleCompare(product)}
                            title={
                              compareIds?.has(product.id)
                                ? "Remove from comparison"
                                : "Compare product"
                            }
                            aria-label={
                              compareIds?.has(product.id)
                                ? `Remove ${product.name} from comparison`
                                : `Compare ${product.name}`
                            }
                          >
                            <GitCompareArrows size={15} />
                          </button>
                        )}
                      </div>
                    )}

                    {isAdmin &&
                      (onEditProduct ||
                        onDeactivateProduct ||
                        onReactivateProduct) && (
                        <div className="product-actions">
                          {onEditProduct && (
                            <button
                              type="button"
                              className="product-edit-button"
                              onClick={() => onEditProduct(product)}
                            >
                              Edit
                            </button>
                          )}
                          {product.is_active && onDeactivateProduct && (
                            <button
                              type="button"
                              className="product-delete-button"
                              onClick={() => onDeactivateProduct(product)}
                            >
                              Deactivate
                            </button>
                          )}
                          {!product.is_active && onReactivateProduct && (
                            <button
                              type="button"
                              className="product-edit-button"
                              onClick={() => onReactivateProduct(product)}
                            >
                              Reactivate
                            </button>
                          )}
                        </div>
                      )}
                  </div>
                </article>
              );
            })}
          </div>

          {products.length === 0 && (
            <EmptyState
              icon={<ShoppingBag size={34} />}
              title="No matching products found"
              description="Try adjusting your search keywords, category filter, or stock toggle."
            />
          )}

          {totalPages > 1 && (
            <nav className="pagination-bar" aria-label="Product pagination">
              <button
                type="button"
                className="product-cancel-button"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
              >
                Previous
              </button>

              <div className="pagination-pages">
                {pageWindow.map((entry, idx) =>
                  entry === "..." ? (
                    <span key={`ellipsis-${idx}`} className="pagination-ellipsis">
                      …
                    </span>
                  ) : (
                    <button
                      key={entry}
                      type="button"
                      className={`page-number-button ${
                        entry === page ? "active" : ""
                      }`}
                      onClick={() => onPageChange(entry)}
                      aria-current={entry === page ? "page" : undefined}
                    >
                      {entry}
                    </button>
                  )
                )}
              </div>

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
    </>
  );
}
