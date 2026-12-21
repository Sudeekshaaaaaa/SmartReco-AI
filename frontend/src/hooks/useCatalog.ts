import { useCallback, useEffect, useState } from "react";
import type { ProductSortBy } from "../components/ProductCatalogue";
import { getPaginatedCatalog } from "../services/productService";
import type { Product } from "../types";

export function useCatalog(enabled: boolean) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [catalogPage, setCatalogPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsError, setProductsError] = useState("");
  const [searchTerm, setSearchTermState] = useState("");
  const [selectedCategory, setSelectedCategoryState] = useState("All");
  const [sortBy, setSortByState] = useState<ProductSortBy>("newest");
  const [inStockOnly, setInStockOnlyState] = useState(false);

  const setSearchTerm = (value: string) => {
    setSearchTermState(value);
    setCatalogPage(1);
  };

  const setSelectedCategory = (value: string) => {
    setSelectedCategoryState(value);
    setCatalogPage(1);
  };

  const setSortBy = (value: ProductSortBy) => {
    setSortByState(value);
    setCatalogPage(1);
  };

  const setInStockOnly = (value: boolean) => {
    setInStockOnlyState(value);
    setCatalogPage(1);
  };

  const fetchCatalogPage = useCallback(
    async (targetPage: number) => {
      if (!enabled) return;
      setProductsLoading(true);
      setProductsError("");
      try {
        const res = await getPaginatedCatalog({
          search: searchTerm,
          category: selectedCategory,
          sort_by: sortBy,
          in_stock_only: inStockOnly,
          page: targetPage,
          page_size: 12,
        });
        setProducts(res.items);
        setCategories(res.categories);
        setTotalProducts(res.total);
        setCatalogPage(res.page);
        setTotalPages(res.total_pages);
      } catch (err) {
        setProductsError(
          err instanceof Error
            ? err.message
            : "Unable to load products. Please try again."
        );
      } finally {
        setProductsLoading(false);
      }
    },
    [enabled, searchTerm, selectedCategory, sortBy, inStockOnly]
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const run = async () => {
      setProductsLoading(true);
      setProductsError("");
      try {
        const res = await getPaginatedCatalog({
          search: searchTerm,
          category: selectedCategory,
          sort_by: sortBy,
          in_stock_only: inStockOnly,
          page: catalogPage,
          page_size: 12,
        });
        if (cancelled) return;
        setProducts(res.items);
        setCategories(res.categories);
        setTotalProducts(res.total);
        setTotalPages(res.total_pages);
      } catch (err) {
        if (cancelled) return;
        setProductsError(
          err instanceof Error
            ? err.message
            : "Unable to load products. Please try again."
        );
      } finally {
        if (!cancelled) setProductsLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [enabled, searchTerm, selectedCategory, sortBy, inStockOnly, catalogPage]);

  const resetCatalog = () => {
    setProducts([]);
    setCategories([]);
    setTotalProducts(0);
    setCatalogPage(1);
    setTotalPages(1);
    setInStockOnlyState(false);
    setProductsError("");
  };

  return {
    products,
    categories,
    totalProducts,
    catalogPage,
    totalPages,
    productsLoading,
    productsError,
    searchTerm,
    setSearchTerm,
    selectedCategory,
    setSelectedCategory,
    sortBy,
    setSortBy,
    inStockOnly,
    setInStockOnly,
    setCatalogPage,
    fetchCatalogPage,
    resetCatalog,
  };
}
