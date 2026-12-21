import type { CartSummary } from "../types";
import { apiRequest } from "./apiClient";

export async function getCart(): Promise<CartSummary> {
  return apiRequest<CartSummary>("/cart/", { auth: true });
}

export async function addToCart(
  productId: number,
  quantity: number = 1
): Promise<CartSummary> {
  return apiRequest<CartSummary>("/cart/", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ product_id: productId, quantity }),
  });
}

export async function updateCartQuantity(
  productId: number,
  quantity: number
): Promise<CartSummary> {
  return apiRequest<CartSummary>(`/cart/${productId}`, {
    method: "PUT",
    auth: true,
    body: JSON.stringify({ quantity }),
  });
}

export async function removeFromCart(productId: number): Promise<CartSummary> {
  return apiRequest<CartSummary>(`/cart/${productId}`, {
    method: "DELETE",
    auth: true,
  });
}

export async function clearCart(): Promise<CartSummary> {
  return apiRequest<CartSummary>("/cart/", {
    method: "DELETE",
    auth: true,
  });
}
