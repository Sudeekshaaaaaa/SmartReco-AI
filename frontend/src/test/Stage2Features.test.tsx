import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductCatalogue } from "../components/ProductCatalogue";
import { ProductComparisonView } from "../components/ProductComparisonView";
import { RecentlyViewedSection } from "../components/RecentlyViewedSection";
import { RecentlyViewedView } from "../components/RecentlyViewedView";
import type { Product, RecentlyViewedItem, UserData } from "../types";

const MOCK_CUSTOMER: UserData = {
  id: 10,
  full_name: "Alice Customer",
  email: "alice@example.com",
  role: "customer",
  is_active: true,
};

const PROD_A: Product = {
  id: 1,
  name: "Pulse Watch Lite",
  brand: null,
  description: "AMOLED display; SpO2 monitor; 7-day battery",
  category: "Wearables",
  price: "2499.00",
  discount_percentage: 15,
  image_url: null,
  stock: 10,
  is_active: true,
  average_rating: null,
  review_count: 0,
};

const PROD_B: Product = {
  id: 2,
  name: "SoundMax Pro ANC",
  brand: "SoundMax",
  description: "Active noise cancellation; USB-C fast charge",
  category: "Audio",
  price: "4999.00",
  discount_percentage: 5,
  image_url: null,
  stock: 3,
  is_active: true,
  average_rating: 4.7,
  review_count: 14,
};

describe("Stage 2: Recently Viewed & Product Comparison UI", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("RecentlyViewedSection and RecentlyViewedView support removal and clear-history confirmation", async () => {
    const entries: RecentlyViewedItem[] = [
      {
        id: 101,
        product_id: PROD_A.id,
        view_count: 2,
        first_viewed_at: "2026-12-19T08:00:00Z",
        last_viewed_at: "2026-12-19T09:00:00Z",
        product: PROD_A,
      },
    ];
    const onRemoveItem = vi.fn().mockResolvedValue(undefined);
    const onClearAll = vi.fn().mockResolvedValue(undefined);
    const onViewAll = vi.fn();

    const { rerender } = render(
      <RecentlyViewedSection
        items={entries}
        total={1}
        loading={false}
        onSelectProduct={vi.fn()}
        onRemoveItem={onRemoveItem}
        onViewAll={onViewAll}
      />
    );

    expect(screen.getByText("Recently Viewed")).toBeInTheDocument();
    expect(screen.getByText("Pulse Watch Lite")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /View all \(1\)/i }));
    expect(onViewAll).toHaveBeenCalledTimes(1);

    rerender(
      <RecentlyViewedView
        items={entries}
        total={1}
        page={1}
        totalPages={1}
        loading={false}
        error=""
        wishlistIds={new Set()}
        compareIds={new Set()}
        onPageChange={vi.fn()}
        onSelectProduct={vi.fn()}
        onAddToCart={vi.fn()}
        onToggleWishlist={vi.fn()}
        onToggleCompare={vi.fn()}
        onRemoveItem={onRemoveItem}
        onClearAll={onClearAll}
        onExploreProducts={vi.fn()}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Remove Pulse Watch Lite from history/i })
    );
    expect(onRemoveItem).toHaveBeenCalledWith(PROD_A.id);

    // Clear history requires confirmation first
    fireEvent.click(screen.getByRole("button", { name: /Clear history/i }));
    expect(
      screen.getByRole("alertdialog", { name: /Confirm clear browsing history/i })
    ).toBeInTheDocument();
    expect(onClearAll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Yes, clear all/i }));
    await waitFor(() => {
      expect(onClearAll).toHaveBeenCalledTimes(1);
    });
  });

  it("ProductComparisonView renders real values, Unavailable fallbacks, differences, and actions", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              product: PROD_A,
              mrp_price: "2940.00",
              availability_status: "In Stock (10 available)",
              specification_highlights: ["AMOLED display", "SpO2 monitor"],
            },
            {
              product: PROD_B,
              mrp_price: "5262.00",
              availability_status: "Low Stock (3 left)",
              specification_highlights: ["Active noise cancellation"],
            },
          ],
          differences: [
            {
              field: "price",
              label: "Selling Price",
              has_difference: true,
              values: { 1: "₹2,499.00", 2: "₹4,999.00" },
            },
            {
              field: "brand",
              label: "Brand",
              has_difference: true,
              values: { 1: null, 2: "SoundMax" },
            },
            {
              field: "average_rating",
              label: "Customer Rating",
              has_difference: true,
              values: { 1: null, 2: "4.7 / 5 (14 reviews)" },
            },
          ],
          lowest_price_product_id: 1,
          highest_rated_product_id: 2,
          highest_discount_product_id: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const onAddToCart = vi.fn();
    const onToggleWishlist = vi.fn();
    const onRemoveCompare = vi.fn();

    render(
      <ProductComparisonView
        compareIdsList={[1, 2]}
        wishlistIds={new Set([2])}
        onSelectProduct={vi.fn()}
        onAddToCart={onAddToCart}
        onToggleWishlist={onToggleWishlist}
        onRemoveCompare={onRemoveCompare}
        onClearCompare={vi.fn()}
        onExploreProducts={vi.fn()}
      />
    );

    expect(await screen.findByText("Pulse Watch Lite")).toBeInTheDocument();
    expect(screen.getByText("SoundMax Pro ANC")).toBeInTheDocument();
    expect(screen.getByText("Lowest Price")).toBeInTheDocument();
    expect(screen.getByText("Top Rated")).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Differs").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getAllByRole("button", { name: /Add to cart/i })[0]);
    expect(onAddToCart).toHaveBeenCalledWith(PROD_A);

    fireEvent.click(
      screen.getByRole("button", { name: /Remove SoundMax Pro ANC from comparison/i })
    );
    expect(onRemoveCompare).toHaveBeenCalledWith(2);
  });

  it("ProductCatalogue renders Compare buttons for customer cards", () => {
    const onToggleCompare = vi.fn();
    render(
      <ProductCatalogue
        user={MOCK_CUSTOMER}
        products={[PROD_A, PROD_B]}
        categories={["Wearables", "Audio"]}
        loading={false}
        error=""
        searchTerm=""
        setSearchTerm={vi.fn()}
        selectedCategory="All"
        setSelectedCategory={vi.fn()}
        sortBy="newest"
        setSortBy={vi.fn()}
        page={1}
        totalPages={1}
        onPageChange={vi.fn()}
        wishlistIds={new Set()}
        compareIds={new Set([1])}
        onSelectProduct={vi.fn()}
        onToggleWishlist={vi.fn()}
        onToggleCompare={onToggleCompare}
        onAddToCart={vi.fn()}
      />
    );

    const compareBtn = screen.getByRole("button", {
      name: /Compare SoundMax Pro ANC/i,
    });
    fireEvent.click(compareBtn);
    expect(onToggleCompare).toHaveBeenCalledWith(PROD_B);
  });
});
