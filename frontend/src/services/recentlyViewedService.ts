import { apiRequest } from "./apiClient";
import type {
  ClearHistoryResponse,
  RecentlyViewedItem,
  RecentlyViewedListResponse,
} from "../types";

export async function getRecentlyViewed(
  page: number = 1,
  pageSize: number = 12
): Promise<RecentlyViewedListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const res = await apiRequest<Partial<RecentlyViewedListResponse>>(
    `/recently-viewed/?${params.toString()}`,
    { auth: true }
  );
  const items = Array.isArray(res?.items) ? res.items : [];
  return {
    items,
    total: typeof res?.total === "number" ? res.total : items.length,
    page: typeof res?.page === "number" ? res.page : page,
    page_size: typeof res?.page_size === "number" ? res.page_size : pageSize,
    total_pages: typeof res?.total_pages === "number" ? res.total_pages : 1,
  };
}

export async function recordRecentlyViewed(
  productId: number
): Promise<RecentlyViewedItem> {
  return apiRequest<RecentlyViewedItem>("/recently-viewed/", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ product_id: productId }),
  });
}

export async function removeRecentlyViewedItem(
  productId: number
): Promise<void> {
  await apiRequest<void>(`/recently-viewed/${productId}`, {
    method: "DELETE",
    auth: true,
  });
}

export async function clearRecentlyViewedHistory(): Promise<ClearHistoryResponse> {
  return apiRequest<ClearHistoryResponse>("/recently-viewed/", {
    method: "DELETE",
    auth: true,
  });
}
