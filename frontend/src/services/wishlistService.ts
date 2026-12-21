import type { WishlistItem } from "../types";
import { apiRequest } from "./apiClient";

export async function getWishlist(): Promise<WishlistItem[]> {
  return apiRequest<WishlistItem[]>("/wishlist/", { auth: true });
}

export async function addToWishlist(productId: number): Promise<WishlistItem> {
  return apiRequest<WishlistItem>("/wishlist/", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ product_id: productId }),
  });
}

export async function removeFromWishlist(productId: number): Promise<void> {
  return apiRequest<void>(`/wishlist/${productId}`, {
    method: "DELETE",
    auth: true,
  });
}
