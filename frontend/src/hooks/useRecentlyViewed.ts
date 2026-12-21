import { useCallback, useEffect, useState } from "react";
import {
  clearRecentlyViewedHistory,
  getRecentlyViewed,
  removeRecentlyViewedItem,
} from "../services/recentlyViewedService";
import type { RecentlyViewedItem } from "../types";

export function useRecentlyViewed(
  enabled: boolean,
  onToast: (message: string) => void
) {
  const [items, setItems] = useState<RecentlyViewedItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchRecentlyViewed = useCallback(
    async (targetPage: number = 1) => {
      if (!enabled) return;
      setLoading(true);
      setError("");
      try {
        const res = await getRecentlyViewed(targetPage, 12);
        setItems(res.items);
        setTotal(res.total);
        setPage(res.page);
        setTotalPages(res.total_pages);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load recently viewed products."
        );
      } finally {
        setLoading(false);
      }
    },
    [enabled]
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await getRecentlyViewed(page, 12);
        if (cancelled) return;
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load recently viewed products."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [enabled, page]);

  const handleRemoveItem = async (productId: number) => {
    try {
      await removeRecentlyViewedItem(productId);
      await fetchRecentlyViewed(page);
      onToast("Removed product from recently viewed.");
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : "Unable to remove recently viewed item."
      );
    }
  };

  const handleClearAll = async () => {
    try {
      const res = await clearRecentlyViewedHistory();
      setItems([]);
      setTotal(0);
      setPage(1);
      setTotalPages(1);
      onToast(res.message || "Cleared browsing history.");
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : "Unable to clear browsing history."
      );
    }
  };

  const resetRecentlyViewed = () => {
    setItems([]);
    setTotal(0);
    setPage(1);
    setTotalPages(1);
    setError("");
  };

  return {
    items,
    total,
    page,
    totalPages,
    loading,
    error,
    setPage,
    refreshRecentlyViewed: () => fetchRecentlyViewed(page),
    handleRemoveItem,
    handleClearAll,
    resetRecentlyViewed,
  };
}
