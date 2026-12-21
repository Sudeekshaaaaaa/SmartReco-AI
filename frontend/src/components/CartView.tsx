import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ShoppingCart,
  Trash2,
  Truck,
} from "lucide-react";
import type { CartSummary, OrderRecord } from "../types";
import { ProductImage } from "./ProductImage";
import { EmptyState } from "./ui/EmptyState";
import { ListSkeleton } from "./ui/LoadingSkeleton";

interface CartViewProps {
  cart: CartSummary | null;
  loading: boolean;
  error: string;
  onUpdateQuantity: (productId: number, quantity: number) => Promise<void>;
  onRemoveItem: (productId: number) => Promise<void>;
  onProceedToCheckout?: () => void;
  onCheckout?: (shippingAddress: string, notes: string) => Promise<OrderRecord>;
  onExploreProducts?: () => void;
}

export function CartView({
  cart,
  loading,
  error,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
  onCheckout,
  onExploreProducts,
}: CartViewProps) {
  const [busyProductId, setBusyProductId] = useState<number | null>(null);
  const [placing, setPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutMessage, setCheckoutMessage] = useState("");

  const subtotalNum = Number(cart?.subtotal || 0);
  const thresholdNum = Number(cart?.free_shipping_threshold || 999);
  const shippingNum = Number(cart?.shipping_charge ?? 0);
  const savingsNum = Number(cart?.discount_savings ?? 0);
  const remainingForFreeShipping = Math.max(0, thresholdNum - subtotalNum);
  const shippingProgressPct = Math.min(
    100,
    Math.round((subtotalNum / Math.max(1, thresholdNum)) * 100)
  );

  const handlePrimaryCheckoutAction = async () => {
    if (onProceedToCheckout) {
      onProceedToCheckout();
      return;
    }
    if (!onCheckout) return;
    setPlacing(true);
    setCheckoutError("");
    setCheckoutMessage("");
    try {
      const order = await onCheckout("", "");
      setCheckoutMessage(
        `Order ${order.order_number || `#${order.id}`} placed successfully.`
      );
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : "Unable to proceed to checkout."
      );
    } finally {
      setPlacing(false);
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SHOPPING CART</span>
          <h2>Your shopping cart</h2>
          <p>
            Stock-validated quantities and backend-verified INR pricing before
            checkout.
          </p>
        </div>
        <span className="product-count">{cart?.total_items || 0} Items</span>
      </div>

      {loading && <ListSkeleton rows={3} />}
      {error && <div className="form-message">{error}</div>}
      {checkoutError && <div className="form-message">{checkoutError}</div>}
      {checkoutMessage && (
        <div className="success-banner">{checkoutMessage}</div>
      )}
      {!loading && cart?.warnings && cart.warnings.length > 0 && (
        <div className="sr-warning-banner" role="alert">
          <AlertTriangle size={18} />
          <span>{cart.warnings.join(" ")}</span>
        </div>
      )}

      {!loading && cart && cart.items.length === 0 && (
        <EmptyState
          icon={<ShoppingCart size={36} />}
          title="Your cart is empty"
          description="Add products from the catalogue or your personalized recommendations to begin checkout."
          actionLabel={onExploreProducts ? "Browse products" : undefined}
          onAction={onExploreProducts}
        />
      )}

      {!loading && cart && cart.items.length > 0 && (
        <div className="cart-layout">
          <div className="cart-items-list">
            {cart.items.map((item) => {
              const unitPrice = Number(item.unit_price ?? item.product.price);
              const isBusy = busyProductId === item.product_id;

              return (
                <div className="cart-row" key={item.id}>
                  <div className="cart-thumb">
                    <ProductImage
                      src={item.product.image_url}
                      alt={item.product.name}
                      fallbackSize={26}
                    />
                  </div>

                  <div className="cart-item-info">
                    {item.product.brand && (
                      <span className="product-brand">{item.product.brand}</span>
                    )}
                    <strong>{item.product.name}</strong>
                    <span>
                      ₹{unitPrice.toLocaleString("en-IN")} each ·{" "}
                      {item.product.stock > 0
                        ? `${item.product.stock} in stock`
                        : "Out of stock"}
                    </span>
                    {item.stock_warning && (
                      <span className="status-pill inactive">
                        {item.stock_warning}
                      </span>
                    )}
                  </div>

                  <div className="cart-qty-controls">
                    <button
                      type="button"
                      className="product-cancel-button"
                      disabled={item.quantity <= 1 || isBusy}
                      aria-label={`Decrease quantity for ${item.product.name}`}
                      onClick={async () => {
                        setBusyProductId(item.product_id);
                        try {
                          await onUpdateQuantity(
                            item.product_id,
                            item.quantity - 1
                          );
                        } finally {
                          setBusyProductId(null);
                        }
                      }}
                    >
                      −
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      className="product-cancel-button"
                      disabled={
                        item.quantity >= item.product.stock || isBusy
                      }
                      aria-label={`Increase quantity for ${item.product.name}`}
                      onClick={async () => {
                        setBusyProductId(item.product_id);
                        try {
                          await onUpdateQuantity(
                            item.product_id,
                            item.quantity + 1
                          );
                        } finally {
                          setBusyProductId(null);
                        }
                      }}
                    >
                      +
                    </button>
                  </div>

                  <div className="cart-line-total">
                    <strong>
                      ₹{Number(item.line_total).toLocaleString("en-IN")}
                    </strong>
                    <button
                      type="button"
                      className="product-delete-button"
                      disabled={isBusy}
                      aria-label={`Remove ${item.product.name}`}
                      onClick={async () => {
                        setBusyProductId(item.product_id);
                        try {
                          await onRemoveItem(item.product_id);
                        } finally {
                          setBusyProductId(null);
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="cart-summary-card">
            <h3>Order summary</h3>

            <div className="sr-shipping-meter">
              <div className="sr-shipping-meter-top">
                <Truck size={15} />
                <span>
                  {remainingForFreeShipping <= 0
                    ? "You unlocked FREE shipping!"
                    : `Add ₹${remainingForFreeShipping.toLocaleString("en-IN")} more for FREE shipping`}
                </span>
              </div>
              <div className="sr-progress-track">
                <div
                  className="sr-progress-fill"
                  style={{ width: `${shippingProgressPct}%` }}
                />
              </div>
            </div>

            <div className="summary-row">
              <span>Items subtotal ({cart.total_items} items)</span>
              <strong>₹{subtotalNum.toLocaleString("en-IN")}</strong>
            </div>

            {savingsNum > 0 && (
              <div className="summary-row sr-savings-row">
                <span>Discount savings</span>
                <strong>−₹{savingsNum.toLocaleString("en-IN")}</strong>
              </div>
            )}

            <div className="summary-row">
              <span>Shipping charges</span>
              <strong>
                {shippingNum === 0
                  ? "FREE"
                  : `₹${shippingNum.toLocaleString("en-IN")}`}
              </strong>
            </div>

            <div className="summary-row summary-total">
              <span>Estimated total</span>
              <strong>
                ₹{Number(cart.total).toLocaleString("en-IN")}
              </strong>
            </div>

            <p className="muted-caption">
              Final prices, stock availability, and shipping are recalculated on
              the backend at checkout.
            </p>

            <button
              type="button"
              className="submit-button"
              style={{ width: "100%" }}
              disabled={placing || Boolean(cart.has_stock_warnings)}
              onClick={handlePrimaryCheckoutAction}
            >
              {placing ? (
                "Processing..."
              ) : cart.has_stock_warnings ? (
                "Resolve stock warnings to order"
              ) : (
                <>
                  Proceed to checkout
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
