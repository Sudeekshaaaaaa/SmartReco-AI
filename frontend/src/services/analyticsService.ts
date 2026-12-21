import type { AnalyticsOverview } from "../types";
import { apiRequest } from "./apiClient";

export async function getAnalyticsOverview(
  granularity: "daily" | "weekly" | "monthly" = "daily"
): Promise<AnalyticsOverview> {
  return apiRequest<AnalyticsOverview>(
    `/analytics/overview?granularity=${granularity}`,
    { auth: true }
  );
}
