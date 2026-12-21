import { useCallback, useMemo, useState } from "react";
import type { Product } from "../types";

const COMPARE_STORAGE_KEY = "smartreco_compare_ids";
export const MAX_COMPARE_PRODUCTS = 4;

function loadStoredCompareIds(): number[] {
  try {
    const raw = sessionStorage.getItem(COMPARE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: number[] = [];
    for (const val of parsed) {
      if (typeof val === "number" && Number.isInteger(val) && val > 0 && !valid.includes(val)) {
        valid.push(val);
      }
      if (valid.length >= MAX_COMPARE_PRODUCTS) break;
    }
    return valid;
  } catch {
    return [];
  }
}

function saveStoredCompareIds(ids: number[]): void {
  try {
    if (ids.length === 0) {
      sessionStorage.removeItem(COMPARE_STORAGE_KEY);
    } else {
      sessionStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(ids));
    }
  } catch {
    // Ignore storage unavailability in restricted test environments
  }
}

export function useCompare(onToast: (message: string) => void) {
  const [compareIdsList, setCompareIdsList] = useState<number[]>(() =>
    loadStoredCompareIds()
  );

  const compareIds = useMemo(() => new Set(compareIdsList), [compareIdsList]);

  const toggleCompare = useCallback(
    (product: Product) => {
      setCompareIdsList((prev) => {
        if (prev.includes(product.id)) {
          const next = prev.filter((id) => id !== product.id);
          saveStoredCompareIds(next);
          onToast(`Removed "${product.name}" from comparison.`);
          return next;
        }
        if (prev.length >= MAX_COMPARE_PRODUCTS) {
          onToast(
            `You can compare up to ${MAX_COMPARE_PRODUCTS} products at once.`
          );
          return prev;
        }
        const next = [...prev, product.id];
        saveStoredCompareIds(next);
        onToast(`Added "${product.name}" to comparison (${next.length}/${MAX_COMPARE_PRODUCTS}).`);
        return next;
      });
    },
    [onToast]
  );

  const removeCompare = useCallback((productId: number) => {
    setCompareIdsList((prev) => {
      const next = prev.filter((id) => id !== productId);
      saveStoredCompareIds(next);
      return next;
    });
  }, []);

  const clearCompare = useCallback(() => {
    setCompareIdsList([]);
    saveStoredCompareIds([]);
  }, []);

  const resetCompare = useCallback(() => {
    setCompareIdsList([]);
    saveStoredCompareIds([]);
  }, []);

  return {
    compareIdsList,
    compareIds,
    toggleCompare,
    removeCompare,
    clearCompare,
    resetCompare,
  };
}
