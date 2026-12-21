import type { OrderStatus, PaymentStatus } from "../../types";

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Payment Pending",
  completed: "Paid",
  failed: "Payment Failed",
  refunded: "Refunded",
  cancelled: "Cancelled",
};

export function OrderStatusBadge({ status }: { status: OrderStatus | string }) {
  const normalized = status.toLowerCase();
  return (
    <span className={`sr-badge sr-order-status-${normalized}`}>
      {ORDER_STATUS_LABELS[normalized] || status}
    </span>
  );
}

export function PaymentStatusBadge({
  status,
  method,
}: {
  status: PaymentStatus | string;
  method?: string;
}) {
  const normalized = status.toLowerCase();
  return (
    <span className={`sr-badge sr-payment-status-${normalized}`}>
      {method ? `${method.toUpperCase()} · ` : ""}
      {PAYMENT_STATUS_LABELS[normalized] || status}
    </span>
  );
}
