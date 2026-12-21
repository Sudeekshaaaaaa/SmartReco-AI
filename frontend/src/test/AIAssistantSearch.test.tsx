import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAssistantView } from "../components/AIAssistantView";
import type { Product } from "../types";
import {
  formatProductInfoSummary,
  matchProductsFromCatalog,
  parseAssistantQuery,
} from "../utils/assistantQueryParser";

const SAMPLE_CATEGORIES = [
  "Accessories",
  "Electronics",
  "Laptops",
  "Mobile Phones",
  "Smart Home",
];

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 1,
    name: "Wireless Bluetooth Headphones",
    description: "Over-ear wireless headphones with deep bass",
    category: "Electronics",
    brand: "SmartReco",
    price: "2499.00",
    discount_percentage: 0,
    image_url: null,
    stock: 25,
    is_active: true,
    average_rating: 4.6,
    review_count: 8,
    interaction_count: 42,
  },
  {
    id: 2,
    name: "SmartReco Smart Watch",
    description: "Fitness tracker watch with heart rate monitor",
    category: "Electronics",
    brand: "SmartReco",
    price: "3499.00",
    discount_percentage: 15,
    image_url: null,
    stock: 15,
    is_active: true,
    average_rating: null,
    review_count: 0,
    interaction_count: 20,
  },
  {
    id: 3,
    name: "Oppo K1 AMOLED (64GB, Astral Blue)",
    description: "6.4-inch AMOLED smartphone mobile phone",
    category: "Mobile Phones",
    brand: "Oppo",
    price: "14490.00",
    discount_percentage: 15,
    image_url: null,
    stock: 17,
    is_active: true,
    average_rating: 4.4,
    review_count: 5,
    interaction_count: 18,
  },
  {
    id: 4,
    name: "Apple iPhone 13 Pro (256GB, Sierra Blue)",
    description: "Flagship smartphone with ProMotion display",
    category: "Mobile Phones",
    brand: "Apple",
    price: "94900.00",
    discount_percentage: 10,
    image_url: null,
    stock: 11,
    is_active: true,
    average_rating: 4.9,
    review_count: 12,
    interaction_count: 55,
  },
  {
    id: 5,
    name: "Deactivated Old Headphones",
    description: "Legacy inactive headphone model",
    category: "Electronics",
    brand: "Legacy",
    price: "999.00",
    discount_percentage: 50,
    image_url: null,
    stock: 10,
    is_active: false,
    average_rating: 5.0,
    review_count: 10,
    interaction_count: 99,
  },
  {
    id: 6,
    name: "Ultrabook Laptop Pro 14",
    description: "Lightweight laptop with 16GB RAM",
    category: "Laptops",
    brand: "Acme",
    price: "58999.00",
    discount_percentage: 12,
    image_url: null,
    stock: 0,
    is_active: true,
    average_rating: 4.7,
    review_count: 4,
    interaction_count: 30,
  },
];

describe("assistantQueryParser", () => {
  it("extracts keyword and product_info intent from natural questions", () => {
    const parsed = parseAssistantQuery("how was the headphone");
    expect(parsed.intent).toBe("product_info");
    expect(parsed.keywords).toEqual(["headphone"]);
    expect(parsed.searchTerm).toBe("headphone");

    const match = matchProductsFromCatalog(
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES,
      parsed
    );
    expect(match.products.map((p) => p.id)).toEqual([1]);
    // Inactive product ID 5 must never be included
    expect(match.products.some((p) => !p.is_active)).toBe(false);
  });

  it("handles plural and spelling variations", () => {
    const headphones = parseAssistantQuery("show me good headphones");
    expect(headphones.keywords).toEqual(["headphone"]);
    expect(headphones.sortBy).toBe("rating");

    const typo = parseAssistantQuery("find hedphones");
    expect(typo.keywords).toEqual(["headphone"]);
    const typoMatch = matchProductsFromCatalog(
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES,
      typo
    );
    expect(typoMatch.products.map((p) => p.id)).toEqual([1]);

    const laptob = parseAssistantQuery("show laptob");
    expect(laptob.keywords).toEqual(["laptop"]);
    const laptobMatch = matchProductsFromCatalog(
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES,
      laptob
    );
    expect(laptobMatch.products.map((p) => p.id)).toEqual([6]);
  });

  it("extracts budget filters including ₹ and k suffixes", () => {
    const parsed = parseAssistantQuery("best mobile under 15000");
    expect(parsed.intent).toBe("budget_search");
    expect(parsed.keywords).toEqual(["mobile"]);
    expect(parsed.maxPrice).toBe(15000);
    expect(parsed.sortBy).toBe("rating");

    const match = matchProductsFromCatalog(
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES,
      parsed
    );
    expect(match.products.map((p) => p.id)).toEqual([3]);

    const kQuery = parseAssistantQuery("phones under ₹15k");
    expect(kQuery.maxPrice).toBe(15000);

    const range = parseAssistantQuery("mobile between 10000 and 20000");
    expect(range.minPrice).toBe(10000);
    expect(range.maxPrice).toBe(20000);
  });

  it("filters discounted products with product keywords", () => {
    const parsed = parseAssistantQuery("show discounted watches");
    expect(parsed.discountOnly).toBe(true);
    expect(parsed.keywords).toEqual(["watch"]);

    const match = matchProductsFromCatalog(
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES,
      parsed
    );
    expect(match.products.map((p) => p.id)).toEqual([2]);
  });

  it("recognizes personalized recommendation, top rated, popular, and discount intents", () => {
    expect(parseAssistantQuery("recommend something for me").intent).toBe(
      "recommendations"
    );
    expect(parseAssistantQuery("Show top discounted offers").intent).toBe(
      "discounts"
    );
    expect(parseAssistantQuery("Find highest rated products").intent).toBe(
      "best_rated"
    );
    expect(parseAssistantQuery("Show popular products right now").intent).toBe(
      "popular"
    );
  });

  it("returns live category and keyword suggestions when nothing matches", () => {
    const parsed = parseAssistantQuery("show me microwave oven");
    const match = matchProductsFromCatalog(
      SAMPLE_PRODUCTS,
      SAMPLE_CATEGORIES,
      parsed
    );
    expect(match.products).toHaveLength(0);
    expect(match.totalMatches).toBe(0);
    expect(match.suggestedCategories.length).toBeGreaterThan(0);
    expect(match.suggestedKeywords.length).toBeGreaterThan(0);
  });

  it("formats factual product summaries without fabricating ratings", () => {
    const rated = formatProductInfoSummary(SAMPLE_PRODUCTS[0]);
    expect(rated).toContain("₹2,499");
    expect(rated).toContain("4.6/5 (8 reviews)");
    expect(rated).toContain("In stock (25 available)");

    const unrated = formatProductInfoSummary(SAMPLE_PRODUCTS[1]);
    expect(unrated).toContain("15% off");
    expect(unrated).toContain("No customer ratings yet");

    const outOfStock = formatProductInfoSummary(SAMPLE_PRODUCTS[5]);
    expect(outOfStock).toContain("Out of stock");
  });
});

describe("AIAssistantView natural-language integration", () => {
  beforeEach(() => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("answers 'how was the headphone' with live product details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/products/catalog")) {
          return new Response(
            JSON.stringify({
              items: SAMPLE_PRODUCTS,
              total: SAMPLE_PRODUCTS.length,
              page: 1,
              page_size: 100,
              total_pages: 1,
              categories: SAMPLE_CATEGORIES,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify([]), { status: 200 });
      })
    );

    render(
      <AIAssistantView
        firstName="Alex"
        wishlistIds={new Set()}
        onSelectProduct={vi.fn()}
        onAddToCart={vi.fn()}
        onToggleWishlist={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Ask AI Shopping Assistant");
    fireEvent.change(input, { target: { value: "how was the headphone" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const matches = await screen.findAllByText(/Wireless Bluetooth Headphones/);
    expect(matches.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/4\.6\/5 \(8 reviews\)/)).toBeInTheDocument();
    expect(
      screen.queryByText(/Deactivated Old Headphones/)
    ).not.toBeInTheDocument();
  });

  it("routes 'recommend something for me' to hybrid recommendations", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/recommendations")) {
        return new Response(
          JSON.stringify([
            {
              product: SAMPLE_PRODUCTS[2],
              score: 0.91,
              method: "hybrid",
              reason: "Popular in Mobile Phones",
              is_fallback: false,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AIAssistantView
        firstName="Alex"
        wishlistIds={new Set()}
        onSelectProduct={vi.fn()}
        onAddToCart={vi.fn()}
        onToggleWishlist={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Ask AI Shopping Assistant");
    fireEvent.change(input, {
      target: { value: "recommend something for me" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText(/Hybrid Collaborative Filtering engine/)
    ).toBeInTheDocument();
    expect(
      screen.getByText("Oppo K1 AMOLED (64GB, Astral Blue)")
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("suggests available categories when no active product matches", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            items: SAMPLE_PRODUCTS,
            total: SAMPLE_PRODUCTS.length,
            page: 1,
            page_size: 100,
            total_pages: 1,
            categories: SAMPLE_CATEGORIES,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    render(
      <AIAssistantView
        firstName="Alex"
        wishlistIds={new Set()}
        onSelectProduct={vi.fn()}
        onAddToCart={vi.fn()}
        onToggleWishlist={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Ask AI Shopping Assistant");
    fireEvent.change(input, { target: { value: "show me toaster oven" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText(/couldn't find active products matching/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/categories like/i)).toBeInTheDocument();
  });
});
