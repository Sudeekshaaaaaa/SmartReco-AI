import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CreditCard,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  getPaymentConfig,
  initiateOnlinePayment,
  reportOnlinePaymentFailure,
  retryOnlinePayment,
  verifyOnlinePayment,
} from "../services/paymentService";
import type {
  CartSummary,
  CheckoutPayload,
  OnlinePaymentInitiateResponse,
  OrderRecord,
  PaymentConfig,
  PaymentMethod,
  UserData,
} from "../types";
import { loadRazorpayCheckoutScript } from "../utils/razorpay";
import { ProductImage } from "./ProductImage";
import { EmptyState } from "./ui/EmptyState";

interface CheckoutViewProps {
  user: UserData;
  cart: CartSummary | null;
  onBackToCart: () => void;
  onPlaceOrder: (payload: CheckoutPayload) => Promise<OrderRecord>;
  onOrderConfirmed: (order: OrderRecord) => void;
  onRefreshCommerce?: () => Promise<void>;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `chk-${crypto.randomUUID()}`;
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutView({
  user,
  cart,
  onBackToCart,
  onPlaceOrder,
  onOrderConfirmed,
  onRefreshCommerce,
}: CheckoutViewProps) {
  const [recipientName, setRecipientName] = useState(user.full_name || "");
  const [recipientPhone, setRecipientPhone] = useState(user.phone || "");
  const [recipientEmail, setRecipientEmail] = useState(user.email || "");
  const [addressLine1, setAddressLine1] = useState(
    user.default_address_line1 || ""
  );
  const [addressLine2, setAddressLine2] = useState(
    user.default_address_line2 || ""
  );
  const [city, setCity] = useState(user.default_city || "");
  const [state, setState] = useState(user.default_state || "");
  const [postalCode, setPostalCode] = useState(user.default_postal_code || "");
  const [country, setCountry] = useState(user.default_country || "India");
  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cod");

  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(
    null
  );
  const [pendingOnlineOrder, setPendingOnlineOrder] =
    useState<OrderRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  // Stable key per checkout screen mount to prevent accidental duplicate submissions
  const idempotencyKey = useMemo(() => generateIdempotencyKey(), []);

  useEffect(() => {
    let active = true;
    getPaymentConfig()
      .then((cfg) => {
        if (active) setPaymentConfig(cfg);
      })
      .catch(() => {
        if (active) {
          setPaymentConfig({
            cod_enabled: true,
            online_payment_configured: false,
            provider: null,
            mode: "unconfigured",
            key_id: null,
            message:
              "Online payment gateway is not configured. Cash on Delivery (COD) is active.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const openRazorpayModal = async (
    session: OnlinePaymentInitiateResponse
  ) => {
    setPendingOnlineOrder(session.order);
    await loadRazorpayCheckoutScript();
    if (!window.Razorpay) {
      throw new Error("Razorpay Checkout SDK unavailable.");
    }

    const rzp = new window.Razorpay({
      key: session.key_id,
      amount: session.amount_paise,
      currency: session.currency,
      name: "SmartReco AI",
      description: `Order ${session.order.order_number || `#${session.order.id}`}`,
      order_id: session.gateway_order_id,
      prefill: {
        name: recipientName.trim(),
        email: recipientEmail.trim(),
        contact: recipientPhone.trim(),
      },
      theme: { color: "#00B981" },
      handler: async (response) => {
        setSubmitting(true);
        setError("");
        setInfoMessage("Verifying payment signature with server...");
        try {
          const verified = await verifyOnlinePayment({
            order_id: session.order.id,
            gateway_order_id: response.razorpay_order_id,
            gateway_payment_id: response.razorpay_payment_id,
            gateway_signature: response.razorpay_signature,
          });
          if (onRefreshCommerce) {
            await onRefreshCommerce();
          }
          setPendingOnlineOrder(null);
          onOrderConfirmed(verified);
        } catch (err) {
          setInfoMessage("");
          setError(
            err instanceof Error
              ? err.message
              : "Payment signature verification failed."
          );
        } finally {
          setSubmitting(false);
        }
      },
      modal: {
        ondismiss: async () => {
          setSubmitting(true);
          try {
            const updated = await reportOnlinePaymentFailure({
              order_id: session.order.id,
              reason: "Payment cancelled by customer in Razorpay Checkout",
              cancelled_by_user: true,
              cancel_order: false,
            });
            setPendingOnlineOrder(updated);
            setInfoMessage("");
            setError(
              "Razorpay checkout was dismissed before payment completed. You can retry payment or cancel this pending order."
            );
          } catch {
            setError(
              "Payment popup closed. Retry payment or cancel the pending order."
            );
          } finally {
            setSubmitting(false);
          }
        },
      },
    });

    rzp.on("payment.failed", async (failEvent) => {
      const code = failEvent?.error?.code;
      const desc =
        failEvent?.error?.description || "Gateway declined the payment.";
      try {
        const updated = await reportOnlinePaymentFailure({
          order_id: session.order.id,
          error_code: code,
          error_description: desc,
          reason: failEvent?.error?.reason || desc,
          cancelled_by_user: false,
          cancel_order: false,
        });
        setPendingOnlineOrder(updated);
      } catch {
        // Keep current pending order reference if logging fails
      }
      setInfoMessage("");
      setError(`Online payment failed: ${desc}`);
      setSubmitting(false);
    });

    rzp.open();
  };

  if ((!cart || cart.items.length === 0) && !pendingOnlineOrder) {
    return (
      <section className="catalogue-section">
        <EmptyState
          icon={<CreditCard size={36} />}
          title="No items to check out"
          description="Your shopping cart is currently empty. Add items before checking out."
          actionLabel="Return to cart"
          onAction={onBackToCart}
        />
      </section>
    );
  }

  const subtotalNum = Number(
    pendingOnlineOrder?.subtotal_amount ?? cart?.subtotal ?? 0
  );
  const shippingNum = Number(
    pendingOnlineOrder?.shipping_charge ?? cart?.shipping_charge ?? 0
  );
  const savingsNum = Number(
    pendingOnlineOrder?.discount_amount ?? cart?.discount_savings ?? 0
  );
  const totalNum = Number(
    pendingOnlineOrder?.total_amount ?? cart?.total ?? subtotalNum + shippingNum
  );
  const onlineAvailable = Boolean(paymentConfig?.online_payment_configured);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setInfoMessage("");

    if (!recipientName.trim() || recipientPhone.trim().length < 7) {
      setError("Please provide recipient name and a valid contact phone number.");
      return;
    }
    if (
      !addressLine1.trim() ||
      !city.trim() ||
      !state.trim() ||
      !postalCode.trim()
    ) {
      setError(
        "Please complete the delivery address (street, city, state, PIN code)."
      );
      return;
    }
    if (paymentMethod === "online" && !onlineAvailable) {
      setError(
        "Online payment gateway is not configured in this environment. Please select Cash on Delivery (COD)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const formattedAddress = [
        addressLine1.trim(),
        addressLine2.trim(),
        city.trim(),
        state.trim(),
        postalCode.trim(),
        country.trim(),
      ]
        .filter(Boolean)
        .join(", ");

      const payload: CheckoutPayload = {
        recipient_name: recipientName.trim(),
        recipient_phone: recipientPhone.trim(),
        recipient_email: recipientEmail.trim(),
        address_line1: addressLine1.trim(),
        address_line2: addressLine2.trim() || undefined,
        city: city.trim(),
        state: state.trim(),
        postal_code: postalCode.trim(),
        country: country.trim() || "India",
        shipping_address: formattedAddress,
        payment_method: paymentMethod,
        idempotency_key: idempotencyKey,
        notes: notes.trim() || undefined,
      };

      if (paymentMethod === "online") {
        const session = await initiateOnlinePayment(payload);
        if (onRefreshCommerce) {
          await onRefreshCommerce();
        }
        await openRazorpayModal(session);
        setSubmitting(false);
        return;
      }

      const order = await onPlaceOrder(payload);
      onOrderConfirmed(order);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to complete checkout."
      );
      setSubmitting(false);
    }
  };

  const handleRetryOnline = async () => {
    if (!pendingOnlineOrder) return;
    setSubmitting(true);
    setError("");
    setInfoMessage("");
    try {
      const session = await retryOnlinePayment(pendingOnlineOrder.id);
      await openRazorpayModal(session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to retry online payment."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelUnpaidOrder = async () => {
    if (!pendingOnlineOrder) return;
    setSubmitting(true);
    setError("");
    try {
      await reportOnlinePaymentFailure({
        order_id: pendingOnlineOrder.id,
        reason: "Customer cancelled unpaid online order",
        cancelled_by_user: true,
        cancel_order: true,
      });
      setPendingOnlineOrder(null);
      if (onRefreshCommerce) {
        await onRefreshCommerce();
      }
      setInfoMessage("Unpaid order cancelled and inventory stock restored.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to cancel pending order."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="catalogue-section">
      <div className="sr-breadcrumb-bar">
        <button
          type="button"
          className="product-cancel-button"
          onClick={onBackToCart}
        >
          <ArrowLeft size={16} />
          Back to cart
        </button>
        <span className="sr-secure-pill">
          <Lock size={14} />
          Server-verified pricing & transactional stock lock
        </span>
      </div>

      <div className="section-heading">
        <div>
          <span className="eyebrow">SECURE CHECKOUT</span>
          <h2>Complete your order</h2>
          <p>
            Confirm customer details, delivery address, and payment method to
            place your order.
          </p>
        </div>
      </div>

      {error && <div className="form-message">{error}</div>}
      {infoMessage && <div className="success-banner">{infoMessage}</div>}

      {pendingOnlineOrder && (
        <div className="sr-warning-banner" role="alert">
          <AlertCircle size={18} />
          <div style={{ flex: 1 }}>
            <strong>
              Pending Online Payment for{" "}
              {pendingOnlineOrder.order_number || `#${pendingOnlineOrder.id}`}
            </strong>
            <div style={{ fontSize: 12, marginTop: 2 }}>
              Stock is reserved. Complete Razorpay verification or cancel to
              release inventory.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="submit-button"
              disabled={submitting}
              onClick={handleRetryOnline}
            >
              <RefreshCw size={14} />
              Retry payment
            </button>
            <button
              type="button"
              className="product-delete-button"
              disabled={submitting}
              onClick={handleCancelUnpaidOrder}
            >
              <XCircle size={14} />
              Cancel order
            </button>
          </div>
        </div>
      )}

      {cart?.has_stock_warnings && !pendingOnlineOrder && (
        <div className="sr-warning-banner" role="alert">
          <AlertCircle size={18} />
          <span>
            Please resolve cart stock warnings before confirming your order.
          </span>
        </div>
      )}

      <form className="sr-checkout-grid" onSubmit={handleSubmit}>
        <div className="sr-checkout-main">
          <div className="sr-checkout-card">
            <div className="sr-card-title-row">
              <UserCheck size={18} />
              <h3>1. Customer & Contact Details</h3>
            </div>

            <div className="sr-form-grid-2">
              <label className="field">
                <span>Full name *</span>
                <input
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Recipient full name"
                  required
                />
              </label>

              <label className="field">
                <span>Phone number *</span>
                <input
                  type="tel"
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  required
                />
              </label>
            </div>

            <label className="field">
              <span>Confirmation email *</span>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
          </div>

          <div className="sr-checkout-card">
            <div className="sr-card-title-row">
              <MapPin size={18} />
              <h3>2. Delivery Address</h3>
            </div>

            <label className="field">
              <span>Street address / Flat / Building *</span>
              <input
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                placeholder="House no., street name, locality"
                required
              />
            </label>

            <label className="field">
              <span>Landmark / Apartment (optional)</span>
              <input
                value={addressLine2}
                onChange={(e) => setAddressLine2(e.target.value)}
                placeholder="Near landmark or apartment block"
              />
            </label>

            <div className="sr-form-grid-3">
              <label className="field">
                <span>City *</span>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru"
                  required
                />
              </label>

              <label className="field">
                <span>State *</span>
                <input
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="Karnataka"
                  required
                />
              </label>

              <label className="field">
                <span>PIN Code *</span>
                <input
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="560001"
                  required
                />
              </label>
            </div>

            <div className="sr-form-grid-2">
              <label className="field">
                <span>Country</span>
                <input
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="India"
                />
              </label>

              <label className="field">
                <span>Delivery notes (optional)</span>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Call on arrival, leave at reception..."
                />
              </label>
            </div>
          </div>

          <div className="sr-checkout-card">
            <div className="sr-card-title-row">
              <CreditCard size={18} />
              <h3>3. Payment Method</h3>
            </div>

            <div className="sr-payment-options">
              <label
                className={`sr-payment-option ${
                  paymentMethod === "cod" ? "selected" : ""
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="cod"
                  checked={paymentMethod === "cod"}
                  onChange={() => setPaymentMethod("cod")}
                />
                <div className="sr-payment-option-body">
                  <div className="sr-payment-option-head">
                    <Banknote size={18} />
                    <strong>Cash on Delivery (COD)</strong>
                    <span className="sr-badge sr-order-status-confirmed">
                      Active
                    </span>
                  </div>
                  <p>
                    Pay in cash or UPI upon delivery. Order starts with payment
                    status Pending until collected.
                  </p>
                </div>
              </label>

              <label
                className={`sr-payment-option ${
                  paymentMethod === "online" ? "selected" : ""
                } ${!onlineAvailable ? "disabled" : ""}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="online"
                  disabled={!onlineAvailable}
                  checked={paymentMethod === "online"}
                  onChange={() => setPaymentMethod("online")}
                />
                <div className="sr-payment-option-body">
                  <div className="sr-payment-option-head">
                    <CreditCard size={18} />
                    <strong>
                      Online Payment (Razorpay{" "}
                      {paymentConfig?.mode === "live" ? "Live" : "Sandbox"})
                    </strong>
                    <span
                      className={`sr-badge ${
                        onlineAvailable
                          ? "sr-order-status-confirmed"
                          : "sr-payment-status-pending"
                      }`}
                    >
                      {onlineAvailable ? "Sandbox Ready" : "Not Configured"}
                    </span>
                  </div>
                  <p>
                    {paymentConfig?.message ||
                      "Online payment gateway credentials are not configured in this environment. Use Cash on Delivery (COD)."}
                  </p>
                </div>
              </label>
            </div>
          </div>
        </div>

        <aside className="cart-summary-card sr-checkout-summary">
          <h3>Order item summary</h3>

          <div className="sr-checkout-items">
            {pendingOnlineOrder
              ? pendingOnlineOrder.items.map((item) => (
                  <div className="sr-checkout-item" key={item.id}>
                    <div className="sr-checkout-thumb">
                      <ProductImage
                        src={item.product_image_snapshot}
                        alt={item.product_name_snapshot}
                        fallbackSize={20}
                      />
                    </div>
                    <div className="sr-checkout-item-meta">
                      <strong>{item.product_name_snapshot}</strong>
                      <span>
                        Qty {item.quantity} × ₹
                        {Number(item.unit_price_snapshot).toLocaleString(
                          "en-IN"
                        )}
                      </span>
                    </div>
                    <strong>
                      ₹{Number(item.line_total).toLocaleString("en-IN")}
                    </strong>
                  </div>
                ))
              : (cart?.items || []).map((item) => (
                  <div className="sr-checkout-item" key={item.id}>
                    <div className="sr-checkout-thumb">
                      <ProductImage
                        src={item.product.image_url}
                        alt={item.product.name}
                        fallbackSize={20}
                      />
                    </div>
                    <div className="sr-checkout-item-meta">
                      <strong>{item.product.name}</strong>
                      <span>
                        Qty {item.quantity} × ₹
                        {Number(
                          item.unit_price ?? item.product.price
                        ).toLocaleString("en-IN")}
                      </span>
                    </div>
                    <strong>
                      ₹{Number(item.line_total).toLocaleString("en-IN")}
                    </strong>
                  </div>
                ))}
          </div>

          <div className="sr-summary-divider" />

          <div className="summary-row">
            <span>
              Subtotal (
              {pendingOnlineOrder
                ? pendingOnlineOrder.items.reduce(
                    (acc, item) => acc + item.quantity,
                    0
                  )
                : cart?.total_items || 0}{" "}
              items)
            </span>
            <strong>₹{subtotalNum.toLocaleString("en-IN")}</strong>
          </div>

          {savingsNum > 0 && (
            <div className="summary-row sr-savings-row">
              <span>Product discount savings</span>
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
            <span>Final payable amount</span>
            <strong>₹{totalNum.toLocaleString("en-IN")}</strong>
          </div>

          <p className="muted-caption">
            <ShieldCheck size={13} style={{ verticalAlign: "text-bottom" }} />{" "}
            We never store card numbers or CVV. All totals and signatures are
            verified authoritatively on the server.
          </p>

          {!pendingOnlineOrder && (
            <button
              type="submit"
              className="submit-button"
              style={{ width: "100%" }}
              disabled={submitting || Boolean(cart?.has_stock_warnings)}
            >
              {submitting
                ? "Confirming order..."
                : paymentMethod === "online"
                  ? `Pay online (Razorpay) · ₹${totalNum.toLocaleString("en-IN")}`
                  : `Confirm COD order · ₹${totalNum.toLocaleString("en-IN")}`}
            </button>
          )}
        </aside>
      </form>
    </section>
  );
}
