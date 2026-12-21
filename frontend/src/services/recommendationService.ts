import type { EvaluationReport, RecommendationItem } from "../types";
import { apiRequest } from "./apiClient";

export type Recommendation = RecommendationItem;

export async function getRecommendations(
  limit: number = 10,
  strategy: "hybrid" | "user_cf" | "item_cf" = "hybrid",
  similarity: "cosine" | "pearson" = "cosine"
): Promise<RecommendationItem[]> {
  return apiRequest<RecommendationItem[]>(
    `/recommendations/?limit=${limit}&strategy=${strategy}&similarity=${similarity}`,
    { auth: true }
  );
}

export async function getSimilarProducts(
  productId: number,
  limit: number = 6
): Promise<RecommendationItem[]> {
  return apiRequest<RecommendationItem[]>(
    `/recommendations/similar/${productId}?limit=${limit}`,
    { auth: true }
  );
}

export async function getEvaluationReport(
  k: number = 5
): Promise<EvaluationReport> {
  return apiRequest<EvaluationReport>(`/recommendations/evaluate?k=${k}`, {
    auth: true,
  });
}
