import type {
  AdminOrderStats,
  CheckoutPayload,
  OrderRecord,
  OrderStatus,
  PaymentStatus,
  ReorderResult,
} from "../types";
import { apiRequest } from "./apiClient";

export async function placeOrder(
  payloadOrAddress?: CheckoutPayload | string,
  notes?: string
): Promise<OrderRecord> {
  const body: CheckoutPayload =
    typeof payloadOrAddress === "object" && payloadOrAddress !== null
      ? payloadOrAddress
      : {
          shipping_address: payloadOrAddress?.trim() || undefined,
          notes: notes?.trim() || undefined,
          payment_method: "cod",
        };

  return apiRequest<OrderRecord>("/orders/", {
    method: "POST",
    auth: true,
    body: JSON.stringify(body),
  });
}

export async function getMyOrders(status?: string): Promise<OrderRecord[]> {
  const qs =
    status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest<OrderRecord[]>(`/orders/${qs}`, { auth: true });
}

export async function getOrderById(orderId: number): Promise<OrderRecord> {
  return apiRequest<OrderRecord>(`/orders/${orderId}`, { auth: true });
}

export interface AdminOrdersFilter {
  search?: string;
  status?: string;
  payment_status?: string;
  date_from?: string;
  date_to?: string;
}

export async function getAllOrdersAdmin(
  filters?: AdminOrdersFilter
): Promise<OrderRecord[]> {
  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  if (filters?.status && filters.status !== "all") {
    params.set("status", filters.status);
  }
  if (filters?.payment_status && filters.payment_status !== "all") {
    params.set("payment_status", filters.payment_status);
  }
  if (filters?.date_from) params.set("date_from", filters.date_from);
  if (filters?.date_to) params.set("date_to", filters.date_to);
  const qs = params.toString();
  return apiRequest<OrderRecord[]>(`/orders/admin/all${qs ? `?${qs}` : ""}`, {
    auth: true,
  });
}

export async function getAdminOrderStats(): Promise<AdminOrderStats> {
  return apiRequest<AdminOrderStats>("/orders/admin/stats", { auth: true });
}

export async function updateOrderStatus(
  orderId: number,
  status: OrderStatus,
  note?: string
): Promise<OrderRecord> {
  return apiRequest<OrderRecord>(`/orders/${orderId}/status`, {
    method: "PATCH",
    auth: true,
    body: JSON.stringify(note ? { status, note } : { status }),
  });
}

export async function updateOrderPaymentStatus(
  orderId: number,
  payment_status: Extract<PaymentStatus, "completed" | "failed" | "refunded">,
  note?: string
): Promise<OrderRecord> {
  return apiRequest<OrderRecord>(`/orders/${orderId}/payment`, {
    method: "PATCH",
    auth: true,
    body: JSON.stringify(note ? { payment_status, note } : { payment_status }),
  });
}

export async function reorderOrder(orderId: number): Promise<ReorderResult> {
  return apiRequest<ReorderResult>(`/orders/${orderId}/reorder`, {
    method: "POST",
    auth: true,
  });
}
