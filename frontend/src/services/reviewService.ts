import type { ProductReviewsSummary, ReviewRecord } from "../types";
import { apiRequest } from "./apiClient";

export async function getProductReviews(
  productId: number
): Promise<ProductReviewsSummary> {
  return apiRequest<ProductReviewsSummary>(`/reviews/product/${productId}`);
}

export async function submitReview(
  productId: number,
  rating: number,
  comment?: string
): Promise<ReviewRecord> {
  return apiRequest<ReviewRecord>("/reviews/", {
    method: "POST",
    auth: true,
    body: JSON.stringify({
      product_id: productId,
      rating,
      comment: comment?.trim() || null,
    }),
  });
}

export async function updateReview(
  reviewId: number,
  rating: number,
  comment?: string
): Promise<ReviewRecord> {
  return apiRequest<ReviewRecord>(`/reviews/${reviewId}`, {
    method: "PUT",
    auth: true,
    body: JSON.stringify({
      rating,
      comment: comment?.trim() || null,
    }),
  });
}

export async function deleteReview(reviewId: number): Promise<void> {
  return apiRequest<void>(`/reviews/${reviewId}`, {
    method: "DELETE",
    auth: true,
  });
}
