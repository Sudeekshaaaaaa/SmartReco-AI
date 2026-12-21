import type {
  InteractionRecord,
  InteractionSummary,
  InteractionType,
} from "../types";
import { apiRequest } from "./apiClient";

export type { InteractionType };

export async function recordInteraction(
  productId: number,
  interactionType: InteractionType,
  rating?: number
): Promise<InteractionRecord> {
  return apiRequest<InteractionRecord>("/interactions/", {
    method: "POST",
    auth: true,
    body: JSON.stringify({
      product_id: productId,
      interaction_type: interactionType,
      ...(rating !== undefined ? { rating } : {}),
    }),
  });
}

export async function getMyInteractions(
  interactionType?: InteractionType
): Promise<InteractionRecord[]> {
  const qs = interactionType ? `?interaction_type=${interactionType}` : "";
  return apiRequest<InteractionRecord[]>(`/interactions/${qs}`, {
    auth: true,
  });
}

export async function getInteractionSummary(): Promise<InteractionSummary> {
  return apiRequest<InteractionSummary>("/interactions/summary", {
    auth: true,
  });
}
