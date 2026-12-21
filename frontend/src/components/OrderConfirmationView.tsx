import {
  CheckCircle2,
  ClipboardList,
  MapPin,
  PackageCheck,
  ShoppingBag,
} from "lucide-react";
import type { OrderRecord } from "../types";
import { OrderStatusBadge, PaymentStatusBadge } from "./ui/StatusBadge";

interface OrderConfirmationViewProps {
  order: OrderRecord;
  onViewOrderDetails: (order: OrderRecord) => void;
  onViewMyOrders: () => void;
  onContinueShopping: () => void;
}

export function OrderConfirmationView({
  order,
  onViewOrderDetails,
  onViewMyOrders,
  onContinueShopping,
}: OrderConfirmationViewProps) {
  return (
    <section className="catalogue-section sr-confirmation-page">
      <div className="sr-confirmation-hero">
        <div className="sr-confirmation-icon">
          <CheckCircle2 size={42} />
        </div>
        <span className="eyebrow">ORDER CONFIRMED</span>
        <h2>Thank you for your purchase!</h2>
        <p>
          Your order{" "}
          <strong>{order.order_number || `#${order.id}`}</strong> has been
          received, stock is reserved, and your purchase history has been
          updated for smarter recommendations.
        </p>

        <div className="sr-confirmation-badges">
          <OrderStatusBadge status={order.status} />
          <PaymentStatusBadge
            status={order.payment_status || "pending"}
            method={order.payment_method || "cod"}
          />
        </div>
      </div>

      <div className="sr-confirmation-grid">
        <div className="sr-checkout-card">
          <h3>
            <PackageCheck size={18} /> Order Summary
          </h3>
          <div className="summary-row">
            <span>Order number</span>
            <strong>{order.order_number || `#${order.id}`}</strong>
          </div>
          <div className="summary-row">
            <span>Order date</span>
            <strong>{new Date(order.created_at).toLocaleString()}</strong>
          </div>
          <div className="summary-row">
            <span>Subtotal</span>
            <strong>
              ₹
              {Number(
                order.subtotal_amount || order.total_amount
              ).toLocaleString("en-IN")}
            </strong>
          </div>
          <div className="summary-row">
            <span>Shipping</span>
            <strong>
              {Number(order.shipping_charge || 0) === 0
                ? "FREE"
                : `₹${Number(order.shipping_charge).toLocaleString("en-IN")}`}
            </strong>
          </div>
          <div className="summary-row summary-total">
            <span>Total payable</span>
            <strong>
              ₹{Number(order.total_amount).toLocaleString("en-IN")}
            </strong>
          </div>
        </div>

        <div className="sr-checkout-card">
          <h3>
            <MapPin size={18} /> Delivery Snapshot
          </h3>
          <p className="sr-address-block">
            <strong>{order.recipient_name || order.customer_name}</strong>
            {order.recipient_phone && <span>Phone: {order.recipient_phone}</span>}
            {order.shipping_address && <span>{order.shipping_address}</span>}
            {order.notes && <span>Note: {order.notes}</span>}
          </p>
        </div>
      </div>

      <div className="sr-confirmation-actions">
        <button
          type="button"
          className="submit-button"
          onClick={() => onViewOrderDetails(order)}
        >
          <ClipboardList size={16} />
          Track order details
        </button>
        <button
          type="button"
          className="sr-navy-button"
          onClick={onViewMyOrders}
        >
          My orders
        </button>
        <button
          type="button"
          className="product-cancel-button"
          onClick={onContinueShopping}
        >
          <ShoppingBag size={16} />
          Continue shopping
        </button>
      </div>
    </section>
  );
}
