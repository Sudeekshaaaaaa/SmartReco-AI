import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  getAdminOrderStats,
  getAllOrdersAdmin,
  getMyOrders,
  updateOrderPaymentStatus,
  updateOrderStatus,
} from "../services/orderService";
import type {
  AdminOrderStats,
  OrderRecord,
  OrderStatus,
  UserData,
} from "../types";
import { ProductImage } from "./ProductImage";
import { EmptyState } from "./ui/EmptyState";
import { ListSkeleton } from "./ui/LoadingSkeleton";
import { StatCard } from "./ui/StatCard";
import { OrderStatusBadge, PaymentStatusBadge } from "./ui/StatusBadge";

interface OrdersViewProps {
  user: UserData;
  onOrderUpdated?: () => void;
  onViewOrderDetails?: (order: OrderRecord) => void;
  onReorder?: (orderId: number) => Promise<void>;
  onExploreProducts?: () => void;
}

const VALID_NEXT_TRANSITIONS: Record<string, OrderStatus[]> = {
  pending: ["confirmed", "processing", "cancelled"],
  confirmed: ["processing", "shipped", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function OrdersView({
  user,
  onOrderUpdated,
  onViewOrderDetails,
  onReorder,
  onExploreProducts,
}: OrdersViewProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [stats, setStats] = useState<AdminOrderStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const isAdmin = user.role === "admin";

  useEffect(() => {
    let cancelled = false;
    const loadOrders = async () => {
      setLoading(true);
      setError("");
      try {
        if (isAdmin) {
          const [ordersRes, statsRes] = await Promise.all([
            getAllOrdersAdmin({
              search: searchTerm || undefined,
              status: statusFilter,
              payment_status: paymentFilter,
              date_from: dateFrom ? `${dateFrom}T00:00:00` : undefined,
              date_to: dateTo ? `${dateTo}T23:59:59` : undefined,
            }),
            getAdminOrderStats().catch(() => null),
          ]);
          if (!cancelled) {
            setOrders(ordersRes);
            setStats(statsRes);
          }
        } else {
          const data = await getMyOrders();
          if (!cancelled) setOrders(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load orders."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadOrders();
    return () => {
      cancelled = true;
    };
  }, [
    user.id,
    isAdmin,
    searchTerm,
    statusFilter,
    paymentFilter,
    dateFrom,
    dateTo,
  ]);

  const filteredCustomerOrders = useMemo(() => {
    if (isAdmin) return orders;
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const matchesNum = (o.order_number || `order #${o.id}`)
          .toLowerCase()
          .includes(q);
        const matchesItem = o.items.some((i) =>
          i.product_name_snapshot.toLowerCase().includes(q)
        );
        return matchesNum || matchesItem;
      }
      return true;
    });
  }, [orders, isAdmin, statusFilter, searchTerm]);

  const displayedOrders = isAdmin ? orders : filteredCustomerOrders;

  const handleStatusUpdate = async (orderId: number, status: OrderStatus) => {
    setError("");
    setFeedback("");
    try {
      const updated = await updateOrderStatus(orderId, status);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? updated : o))
      );
      setFeedback(`Order #${orderId} updated to "${status}".`);
      if (isAdmin) {
        getAdminOrderStats()
          .then(setStats)
          .catch(() => {});
      }
      onOrderUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update order status."
      );
    }
  };

  const handleMarkCodPaid = async (orderId: number) => {
    setError("");
    setFeedback("");
    try {
      const updated = await updateOrderPaymentStatus(
        orderId,
        "completed",
        "COD payment collected and verified by admin"
      );
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? updated : o))
      );
      setFeedback(`Order #${orderId} payment marked as completed.`);
      getAdminOrderStats()
        .then(setStats)
        .catch(() => {});
      onOrderUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update payment status."
      );
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">
            {isAdmin ? "ORDER OPERATIONS" : "PURCHASE HISTORY"}
          </span>
          <h2>{isAdmin ? "Order Management" : "My Orders"}</h2>
          <p>
            {isAdmin
              ? "Search orders, verify customer details, manage permitted status transitions, and reconcile COD collections."
              : "Track your orders, view tracking timelines, cancel eligible orders, or reorder favorites."}
          </p>
        </div>
        <span className="product-count">{displayedOrders.length} Orders</span>
      </div>

      {isAdmin && stats && (
        <div className="sr-kpi-grid" style={{ marginBottom: 22 }}>
          <StatCard
            label="TOTAL ORDERS"
            value={stats.total_orders}
            subtitle={`${stats.pending_orders} pending · ${stats.delivered_orders} delivered`}
            tone="navy"
          />
          <StatCard
            label="PAID REVENUE"
            value={`₹${stats.paid_revenue.toLocaleString("en-IN")}`}
            subtitle="Collected & verified"
            tone="green"
          />
          <StatCard
            label="PENDING COD"
            value={`₹${stats.pending_cod_amount.toLocaleString("en-IN")}`}
            subtitle="Awaiting collection"
            tone="warning"
          />
          <StatCard
            label="CANCELLED ORDERS"
            value={stats.cancelled_orders}
            subtitle="Stock restored"
            tone="error"
          />
        </div>
      )}

      <div
        className={`sr-filter-toolbar ${isAdmin ? "admin" : "customer"}`}
      >
        <div className="sr-search-input-wrap">
          <Search size={16} />
          <input
            type="search"
            aria-label="Search orders"
            placeholder={
              isAdmin
                ? "Search by order number, customer name, or email..."
                : "Search by order number or product..."
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by order status"
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="processing">Processing</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>

        {isAdmin && (
          <>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              aria-label="Filter by payment status"
            >
              <option value="all">All payments</option>
              <option value="pending">Payment Pending</option>
              <option value="completed">Paid</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>

            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
            <input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </>
        )}
      </div>

      {loading && <ListSkeleton rows={3} />}
      {error && <div className="form-message">{error}</div>}
      {feedback && <div className="success-banner">{feedback}</div>}

      {!loading && !error && displayedOrders.length === 0 && (
        <EmptyState
          icon={<ClipboardList size={36} />}
          title="No orders found"
          description={
            isAdmin
              ? "No customer orders match your current search or filter criteria."
              : "Orders placed from your shopping cart will appear here with full tracking."
          }
          actionLabel={!isAdmin && onExploreProducts ? "Start shopping" : undefined}
          onAction={onExploreProducts}
        />
      )}

      {!loading && !error && displayedOrders.length > 0 && (
        <div className="orders-list">
          {displayedOrders.map((order) => {
            const validNext = VALID_NEXT_TRANSITIONS[order.status] || [];
            const canCancel =
              !isAdmin &&
              (order.status === "pending" || order.status === "confirmed");

            return (
              <article className="order-card" key={order.id}>
                <div className="order-card-header">
                  <div>
                    <div className="sr-order-title-row">
                      <strong>
                        {order.order_number || `Order #${order.id}`}
                      </strong>
                      {order.order_number && (
                        <span className="muted-caption">Order #{order.id}</span>
                      )}
                    </div>
                    <span>
                      Placed on {new Date(order.created_at).toLocaleString()}
                      {isAdmin
                        ? ` · ${order.customer_name || order.recipient_name || `User #${order.user_id}`}${order.customer_email ? ` (${order.customer_email})` : ""}`
                        : ""}
                    </span>
                  </div>

                  <div className="order-header-right">
                    <OrderStatusBadge status={order.status} />
                    <PaymentStatusBadge
                      status={order.payment_status || "pending"}
                      method={order.payment_method || "cod"}
                    />
                    <strong className="sr-order-total-amount">
                      ₹{Number(order.total_amount).toLocaleString("en-IN")}
                    </strong>
                  </div>
                </div>

                <div className="order-items-table">
                  {order.items.map((item) => (
                    <div className="order-item-row" key={item.id}>
                      <div className="sr-order-item-left">
                        <div className="sr-order-thumb">
                          <ProductImage
                            src={item.product_image_snapshot}
                            alt={item.product_name_snapshot}
                            fallbackSize={18}
                          />
                        </div>
                        <span>
                          {item.product_name_snapshot} × {item.quantity}
                        </span>
                      </div>
                      <span>
                        ₹
                        {Number(item.unit_price_snapshot).toLocaleString(
                          "en-IN"
                        )}{" "}
                        each ·{" "}
                        <strong>
                          ₹{Number(item.line_total).toLocaleString("en-IN")}
                        </strong>
                      </span>
                    </div>
                  ))}
                </div>

                {order.shipping_address && (
                  <p className="order-meta">
                    Delivery: {order.shipping_address}
                    {order.recipient_phone
                      ? ` · Phone: ${order.recipient_phone}`
                      : ""}
                  </p>
                )}

                <div className="order-actions">
                  {onViewOrderDetails && (
                    <button
                      type="button"
                      className="product-cancel-button"
                      onClick={() => onViewOrderDetails(order)}
                    >
                      <Eye size={15} />
                      View details
                    </button>
                  )}

                  {!isAdmin && onReorder && (
                    <button
                      type="button"
                      className="product-edit-button"
                      onClick={() => onReorder(order.id)}
                    >
                      <RotateCcw size={15} />
                      Reorder
                    </button>
                  )}

                  {isAdmin && validNext.length > 0 && (
                    <label className="order-status-select">
                      <span>Update status:</span>
                      <select
                        value={order.status}
                        onChange={(e) => {
                          const next = e.target.value as OrderStatus;
                          if (next !== order.status) {
                            handleStatusUpdate(order.id, next);
                          }
                        }}
                      >
                        <option value={order.status}>{order.status}</option>
                        {validNext.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {isAdmin &&
                    order.payment_method === "cod" &&
                    order.payment_status === "pending" &&
                    order.status !== "cancelled" && (
                      <button
                        type="button"
                        className="product-edit-button"
                        onClick={() => handleMarkCodPaid(order.id)}
                      >
                        <CheckCircle2 size={15} />
                        Mark COD paid
                      </button>
                    )}

                  {canCancel && (
                    <button
                      type="button"
                      className="product-delete-button"
                      onClick={() => handleStatusUpdate(order.id, "cancelled")}
                    >
                      Cancel order
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
