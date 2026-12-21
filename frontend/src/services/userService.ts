import type { ManagedUser, UserListResponse } from "../types";
import { apiRequest } from "./apiClient";

export interface UserQueryParams {
  search?: string;
  role?: string;
  is_active?: boolean;
  page?: number;
  page_size?: number;
}

export async function listUsers(): Promise<ManagedUser[]> {
  return apiRequest<ManagedUser[]>("/users/", { auth: true });
}

export async function getPaginatedUsers(
  params: UserQueryParams = {}
): Promise<UserListResponse> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.role && params.role !== "all") qs.set("role", params.role);
  if (params.is_active !== undefined) {
    qs.set("is_active", String(params.is_active));
  }
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const query = qs.toString();
  return apiRequest<UserListResponse>(
    `/users/paginated${query ? `?${query}` : ""}`,
    { auth: true }
  );
}

export async function updateUserStatus(
  userId: number,
  isActive: boolean
): Promise<{ message: string; id: number; is_active: boolean }> {
  return apiRequest(`/users/${userId}/status`, {
    method: "PATCH",
    auth: true,
    body: JSON.stringify({ is_active: isActive }),
  });
}

export async function updateUserRole(
  userId: number,
  role: string
): Promise<{ message: string; id: number; role: string }> {
  return apiRequest(`/users/${userId}/role`, {
    method: "PATCH",
    auth: true,
    body: JSON.stringify({ role }),
  });
}
