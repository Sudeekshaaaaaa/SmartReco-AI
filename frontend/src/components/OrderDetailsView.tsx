import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  Truck,
  XCircle,
} from "lucide-react";
import {
  updateOrderPaymentStatus,
  updateOrderStatus,
} from "../services/orderService";
import {
  getPaymentConfig,
  reportOnlinePaymentFailure,
  retryOnlinePayment,
  verifyOnlinePayment,
} from "../services/paymentService";
import type { OrderRecord, OrderStatus, UserData } from "../types";
import { loadRazorpayCheckoutScript } from "../utils/razorpay";
import { ProductImage } from "./ProductImage";
import { OrderStatusBadge, PaymentStatusBadge } from "./ui/StatusBadge";

interface OrderDetailsViewProps {
  order: OrderRecord;
  user: UserData;
  onBack: () => void;
  onOrderChanged: (updated: OrderRecord) => void;
  onReorder?: (orderId: number) => Promise<void>;
}

const TIMELINE_STAGES: Array<{ key: OrderStatus; label: string }> = [
  { key: "pending", label: "Pending" },
  { key: "confirmed", label: "Confirmed" },
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
];

const ADMIN_NEXT_STATUSES: Record<string, OrderStatus[]> = {
  pending: ["confirmed", "processing", "cancelled"],
  confirmed: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function OrderDetailsView({
  order,
  user,
  onBack,
  onOrderChanged,
  onReorder,
}: OrderDetailsViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [onlineConfigured, setOnlineConfigured] = useState(false);
  const isAdmin = user.role === "admin";
  const canCustomerCancel =
    !isAdmin && (order.status === "pending" || order.status === "confirmed");
  const canRetryOnline =
    !isAdmin &&
    onlineConfigured &&
    order.payment_method === "online" &&
    order.status !== "cancelled" &&
    (order.payment_status === "pending" || order.payment_status === "failed");
  const nextOptions = ADMIN_NEXT_STATUSES[order.status] || [];

  useEffect(() => {
    if (isAdmin || order.payment_method !== "online") return;
    let active = true;
    getPaymentConfig()
      .then((cfg) => {
        if (active) setOnlineConfigured(cfg.online_payment_configured);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin, order.payment_method]);

  const handleRetryOnlinePayment = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const session = await retryOnlinePayment(order.id);
      await loadRazorpayCheckoutScript();
      if (!window.Razorpay) {
        throw new Error("Razorpay Checkout SDK unavailable.");
      }
      const rzp = new window.Razorpay({
        key: session.key_id,
        amount: session.amount_paise,
        currency: session.currency,
        name: "SmartReco AI",
        description: `Order ${order.order_number || `#${order.id}`}`,
        order_id: session.gateway_order_id,
        prefill: {
          name: order.recipient_name || user.full_name,
          email: order.recipient_email || user.email,
          contact: order.recipient_phone || user.phone || undefined,
        },
        theme: { color: "#00B981" },
        handler: async (response) => {
          setBusy(true);
          try {
            const verified = await verifyOnlinePayment({
              order_id: order.id,
              gateway_order_id: response.razorpay_order_id,
              gateway_payment_id: response.razorpay_payment_id,
              gateway_signature: response.razorpay_signature,
            });
            onOrderChanged(verified);
            setFeedback("Online payment verified and order confirmed.");
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : "Payment signature verification failed."
            );
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            try {
              const updated = await reportOnlinePaymentFailure({
                order_id: order.id,
                reason: "Payment dismissed by customer",
                cancelled_by_user: true,
              });
              onOrderChanged(updated);
            } catch {
              // ignore
            }
            setError("Payment modal dismissed before completion.");
            setBusy(false);
          },
        },
      });
      rzp.on("payment.failed", async (failEv) => {
        const desc = failEv?.error?.description || "Payment declined";
        try {
          const updated = await reportOnlinePaymentFailure({
            order_id: order.id,
            error_code: failEv?.error?.code,
            error_description: desc,
            reason: desc,
          });
          onOrderChanged(updated);
        } catch {
          // ignore
        }
        setError(`Online payment failed: ${desc}`);
        setBusy(false);
      });
      rzp.open();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to initiate online retry."
      );
      setBusy(false);
    }
  };

  const currentStageIndex = TIMELINE_STAGES.findIndex(
    (s) => s.key === order.status
  );

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const updated = await updateOrderStatus(order.id, nextStatus);
      onOrderChanged(updated);
      setFeedback(`Order status updated to "${nextStatus}".`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update order status."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMarkCodPaid = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const updated = await updateOrderPaymentStatus(
        order.id,
        "completed",
        "COD payment collected and verified by admin"
      );
      onOrderChanged(updated);
      setFeedback("Payment marked as completed.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update payment status."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="catalogue-section">
      <div className="sr-breadcrumb-bar">
        <button type="button" className="product-cancel-button" onClick={onBack}>
          <ArrowLeft size={16} />
          Back to orders
        </button>
        <div className="sr-confirmation-badges">
          <OrderStatusBadge status={order.status} />
          <PaymentStatusBadge
            status={order.payment_status || "pending"}
            method={order.payment_method || "cod"}
          />
        </div>
      </div>

      <div className="section-heading">
        <div>
          <span className="eyebrow">ORDER DETAILS & TRACKING</span>
          <h2>{order.order_number || `Order #${order.id}`}</h2>
          <p>
            Placed on {new Date(order.created_at).toLocaleString()}
            {isAdmin && order.customer_name
              ? ` · Customer: ${order.customer_name} (${order.customer_email || `User #${order.user_id}`})`
              : ""}
          </p>
        </div>

        <div className="heading-actions">
          {canRetryOnline && (
            <button
              type="button"
              className="submit-button"
              disabled={busy}
              onClick={handleRetryOnlinePayment}
            >
              <RefreshCw size={15} />
              Pay online now
            </button>
          )}

          {!isAdmin && onReorder && (
            <button
              type="button"
              className="product-edit-button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await onReorder(order.id);
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Unable to reorder."
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RotateCcw size={15} />
              Reorder items
            </button>
          )}

          {canCustomerCancel && (
            <button
              type="button"
              className="product-delete-button"
              disabled={busy}
              onClick={() => handleStatusChange("cancelled")}
            >
              <XCircle size={15} />
              Cancel order
            </button>
          )}
        </div>
      </div>

      {error && <div className="form-message">{error}</div>}
      {feedback && <div className="success-banner">{feedback}</div>}

      {/* Visual Order Tracking Timeline */}
      <div className="sr-checkout-card" style={{ marginBottom: 22 }}>
        <div className="sr-card-title-row">
          <Truck size={18} />
          <h3>Order Tracking Timeline</h3>
        </div>

        {order.status === "cancelled" ? (
          <div className="sr-cancelled-banner">
            <XCircle size={20} />
            <div>
              <strong>Order Cancelled</strong>
              <p>
                This order was cancelled and reserved stock has been restored to
                inventory.
              </p>
            </div>
          </div>
        ) : (
          <div className="sr-timeline-stepper">
            {TIMELINE_STAGES.map((stage, idx) => {
              const reached = currentStageIndex >= idx;
              return (
                <div
                  key={stage.key}
                  className={`sr-timeline-step ${reached ? "reached" : ""}`}
                >
                  <div className="sr-timeline-dot">
                    {reached ? (
                      <CheckCircle2 size={18} />
                    ) : (
                      <Clock size={16} />
                    )}
                  </div>
                  <span>{stage.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {order.status_history && order.status_history.length > 0 && (
          <div className="sr-history-log">
            <h4>Activity Log</h4>
            <ul>
              {order.status_history.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <strong>{entry.to_status.toUpperCase()}</strong>
                    {entry.note && <span> — {entry.note}</span>}
                  </div>
                  <small>
                    {new Date(entry.created_at).toLocaleString()}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="sr-checkout-grid">
        <div className="sr-checkout-main">
          <div className="sr-checkout-card">
            <div className="sr-card-title-row">
              <Package size={18} />
              <h3>Purchased Items ({order.items.length})</h3>
            </div>

            <div className="sr-order-detail-items">
              {order.items.map((item) => (
                <div className="sr-order-detail-item" key={item.id}>
                  <div className="cart-thumb">
                    <ProductImage
                      src={item.product_image_snapshot}
                      alt={item.product_name_snapshot}
                      fallbackSize={24}
                    />
                  </div>
                  <div className="sr-order-detail-item-info">
                    {item.product_brand_snapshot && (
                      <span className="product-brand">
                        {item.product_brand_snapshot}
                      </span>
                    )}
                    <strong>{item.product_name_snapshot}</strong>
                    <span>
                      Qty {item.quantity} × ₹
                      {Number(item.unit_price_snapshot).toLocaleString("en-IN")}
                      {item.product_category_snapshot
                        ? ` · ${item.product_category_snapshot}`
                        : ""}
                    </span>
                  </div>
                  <strong className="sr-order-line-price">
                    ₹{Number(item.line_total).toLocaleString("en-IN")}
                  </strong>
                </div>
              ))}
            </div>
          </div>

          {isAdmin && (
            <div className="sr-checkout-card">
              <h3>Admin Order Controls</h3>
              <div className="sr-admin-order-controls">
                {nextOptions.length > 0 && (
                  <label className="order-status-select">
                    <span>Advance order status:</span>
                    <select
                      value=""
                      disabled={busy}
                      onChange={(e) => {
                        if (e.target.value) {
                          handleStatusChange(e.target.value as OrderStatus);
                        }
                      }}
                    >
                      <option value="">Select next status...</option>
                      {nextOptions.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {order.payment_method === "cod" &&
                  order.payment_status === "pending" &&
                  order.status !== "cancelled" && (
                    <button
                      type="button"
                      className="submit-button"
                      disabled={busy}
                      onClick={handleMarkCodPaid}
                    >
                      Mark COD payment collected
                    </button>
                  )}
              </div>
            </div>
          )}
        </div>

        <aside className="sr-checkout-main">
          <div className="sr-checkout-card">
            <div className="sr-card-title-row">
              <CreditCard size={18} />
              <h3>Payment & Pricing Summary</h3>
            </div>
            <div className="summary-row">
              <span>Method</span>
              <strong>{(order.payment_method || "cod").toUpperCase()}</strong>
            </div>
            <div className="summary-row">
              <span>Payment status</span>
              <PaymentStatusBadge
                status={order.payment_status || "pending"}
              />
            </div>
            <div className="summary-row">
              <span>Items subtotal</span>
              <strong>
                ₹
                {Number(
                  order.subtotal_amount || order.total_amount
                ).toLocaleString("en-IN")}
              </strong>
            </div>
            {Number(order.discount_amount || 0) > 0 && (
              <div className="summary-row sr-savings-row">
                <span>Product savings</span>
                <strong>
                  −₹{Number(order.discount_amount).toLocaleString("en-IN")}
                </strong>
              </div>
            )}
            <div className="summary-row">
              <span>Shipping</span>
              <strong>
                {Number(order.shipping_charge || 0) === 0
                  ? "FREE"
                  : `₹${Number(order.shipping_charge).toLocaleString("en-IN")}`}
              </strong>
            </div>
            <div className="summary-row summary-total">
              <span>Total amount</span>
              <strong>
                ₹{Number(order.total_amount).toLocaleString("en-IN")}
              </strong>
            </div>
          </div>

          <div className="sr-checkout-card">
            <div className="sr-card-title-row">
              <MapPin size={18} />
              <h3>Delivery Details</h3>
            </div>
            <div className="sr-address-block">
              <strong>
                {order.recipient_name || order.customer_name || "Customer"}
              </strong>
              {order.recipient_phone && (
                <span>Phone: {order.recipient_phone}</span>
              )}
              {order.recipient_email && (
                <span>Email: {order.recipient_email}</span>
              )}
              <span>
                {order.shipping_address || "No shipping address provided"}
              </span>
              {order.notes && <span>Notes: {order.notes}</span>}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
