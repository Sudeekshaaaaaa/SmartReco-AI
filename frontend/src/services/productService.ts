import type {
  Product,
  ProductCatalogResponse,
  ProductCompareResponse,
  ProductInput,
  ProductUpdate,
} from "../types";
import { apiRequest } from "./apiClient";

export type { Product, ProductInput, ProductUpdate };

export interface CatalogQueryParams {
  search?: string;
  category?: string;
  sort_by?: "newest" | "price_asc" | "price_desc" | "popularity" | "rating";
  in_stock_only?: boolean;
  include_inactive?: boolean;
  page?: number;
  page_size?: number;
}

function buildQuery(params: CatalogQueryParams): string {
  const searchParams = new URLSearchParams();
  if (params.search?.trim()) searchParams.set("search", params.search.trim());
  if (params.category && params.category !== "All") {
    searchParams.set("category", params.category);
  }
  if (params.sort_by) searchParams.set("sort_by", params.sort_by);
  if (params.in_stock_only) searchParams.set("in_stock_only", "true");
  if (params.include_inactive !== undefined) {
    searchParams.set("include_inactive", String(params.include_inactive));
  }
  if (params.page) searchParams.set("page", String(params.page));
  if (params.page_size) searchParams.set("page_size", String(params.page_size));
  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

export async function getProducts(): Promise<Product[]> {
  return apiRequest<Product[]>("/products/");
}

export async function getPaginatedCatalog(
  params: CatalogQueryParams = {}
): Promise<ProductCatalogResponse> {
  return apiRequest<ProductCatalogResponse>(
    `/products/catalog${buildQuery(params)}`
  );
}

export async function getAdminProducts(
  params: CatalogQueryParams = {}
): Promise<ProductCatalogResponse> {
  return apiRequest<ProductCatalogResponse>(
    `/products/admin/all${buildQuery(params)}`,
    { auth: true }
  );
}

export async function addProduct(data: ProductInput): Promise<Product> {
  return apiRequest<Product>("/products/", {
    method: "POST",
    auth: true,
    body: JSON.stringify(data),
  });
}

export async function updateProduct(
  productId: number,
  data: ProductUpdate
): Promise<Product> {
  return apiRequest<Product>(`/products/${productId}`, {
    method: "PUT",
    auth: true,
    body: JSON.stringify(data),
  });
}

export async function deleteProduct(productId: number): Promise<Product> {
  return apiRequest<Product>(`/products/${productId}`, {
    method: "DELETE",
    auth: true,
  });
}

export async function reactivateProduct(productId: number): Promise<Product> {
  return apiRequest<Product>(`/products/${productId}/reactivate`, {
    method: "PATCH",
    auth: true,
  });
}

export async function compareProducts(
  productIds: number[]
): Promise<ProductCompareResponse> {
  const unique = Array.from(new Set(productIds)).slice(0, 4);
  return apiRequest<ProductCompareResponse>(
    `/products/compare?ids=${encodeURIComponent(unique.join(","))}`
  );
}
