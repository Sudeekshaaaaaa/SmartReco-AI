import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { AuthScreen } from "../components/AuthScreen";
import { CartView } from "../components/CartView";
import { ProductCatalogue } from "../components/ProductCatalogue";
import { RecommendationsView } from "../components/RecommendationsView";
import { UserManagement } from "../components/UserManagement";
import { recordInteraction } from "../services/interactionService";
import type { Product, UserData } from "../types";

const MOCK_CUSTOMER: UserData = {
  id: 10,
  full_name: "Alice Customer",
  email: "alice@example.com",
  role: "customer",
  is_active: true,
};

const MOCK_PRODUCTS: Product[] = [
  {
    id: 1,
    name: "Wireless Headphones",
    description: "Bluetooth headphones with ANC",
    category: "Audio",
    price: "2499.00",
    image_url: null,
    stock: 8,
    is_active: true,
    average_rating: 4.5,
    review_count: 2,
    interaction_count: 10,
  },
];

describe("SmartReco AI Frontend Suite", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders login and registration tabs on AuthScreen", () => {
    const setMode = vi.fn();
    render(
      <AuthScreen
        mode="login"
        setMode={setMode}
        fullName=""
        setFullName={vi.fn()}
        email=""
        setEmail={vi.fn()}
        password=""
        setPassword={vi.fn()}
        loading={false}
        message=""
        setMessage={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    expect(screen.getByText("Welcome back")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Create account"));
    expect(setMode).toHaveBeenCalledWith("register");
  });

  it("loads products on authenticated dashboard and handles navigation", async () => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) {
        return new Response(JSON.stringify(MOCK_CUSTOMER), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/products/catalog")) {
        return new Response(
          JSON.stringify({
            items: MOCK_PRODUCTS,
            total: 1,
            page: 1,
            page_size: 9,
            total_pages: 1,
            categories: ["Audio"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/wishlist/")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/cart/")) {
        return new Response(
          JSON.stringify({
            items: [],
            total_items: 0,
            subtotal: "0.00",
            total: "0.00",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/recommendations/")) {
        return new Response(
          JSON.stringify([
            {
              product: MOCK_PRODUCTS[0],
              recommendation_score: 0.9123,
              strategy: "hybrid_cf",
              is_fallback: false,
              reason: "Similar customers interacted with this product",
              breakdown: { user_cf: 0.9, item_cf: 0.8, popularity: 0.5 },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Welcome back, Alice!")).toBeInTheDocument();
    });

    expect(await screen.findByText("Wireless Headphones")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Recommendations"));
    await waitFor(() => {
      expect(
        screen.getByText("Similar customers interacted with this product")
      ).toBeInTheDocument();
    });
  });

  it("triggers search, category filter, and sort callbacks on ProductCatalogue", () => {
    const setSearchTerm = vi.fn();
    const setSelectedCategory = vi.fn();
    const setSortBy = vi.fn();

    render(
      <ProductCatalogue
        user={MOCK_CUSTOMER}
        products={MOCK_PRODUCTS}
        categories={["Audio", "Home"]}
        loading={false}
        error=""
        searchTerm=""
        setSearchTerm={setSearchTerm}
        selectedCategory="All"
        setSelectedCategory={setSelectedCategory}
        sortBy="newest"
        setSortBy={setSortBy}
        page={1}
        totalPages={1}
        onPageChange={vi.fn()}
        wishlistIds={new Set()}
        onSelectProduct={vi.fn()}
      />
    );

    fireEvent.change(
      screen.getByPlaceholderText(
        "Search products by name, category, or description..."
      ),
      { target: { value: "Headphones" } }
    );
    expect(setSearchTerm).toHaveBeenCalledWith("Headphones");

    fireEvent.change(screen.getByLabelText("Filter by category"), {
      target: { value: "Audio" },
    });
    expect(setSelectedCategory).toHaveBeenCalledWith("Audio");

    fireEvent.change(screen.getByLabelText("Sort products"), {
      target: { value: "price_asc" },
    });
    expect(setSortBy).toHaveBeenCalledWith("price_asc");
  });

  it("renders brand, discount badge, stock filter, and multi-page pagination on ProductCatalogue", () => {
    const onPageChange = vi.fn();
    const onInStockOnlyChange = vi.fn();
    const discountedProduct: Product = {
      ...MOCK_PRODUCTS[0],
      brand: "Sony",
      discount_percentage: 20,
    };

    render(
      <ProductCatalogue
        user={MOCK_CUSTOMER}
        products={[discountedProduct]}
        categories={["Audio"]}
        loading={false}
        error=""
        searchTerm=""
        setSearchTerm={vi.fn()}
        selectedCategory="All"
        setSelectedCategory={vi.fn()}
        sortBy="newest"
        setSortBy={vi.fn()}
        inStockOnly={false}
        onInStockOnlyChange={onInStockOnlyChange}
        page={1}
        totalPages={10}
        onPageChange={onPageChange}
        wishlistIds={new Set()}
        onSelectProduct={vi.fn()}
      />
    );

    expect(screen.getByText("Sony")).toBeInTheDocument();
    expect(screen.getByText("-20%")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("In stock only"));
    expect(onInStockOnlyChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole("button", { name: "10" }));
    expect(onPageChange).toHaveBeenCalledWith(10);
  });

  it("displays fallback and personalized recommendations with explanations", async () => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify([
            {
              product: MOCK_PRODUCTS[0],
              recommendation_score: 0.75,
              strategy: "popularity_fallback",
              is_fallback: true,
              reason: "Popular in the SmartReco AI catalog (cold-start fallback)",
              breakdown: { user_cf: 0, item_cf: 0, popularity: 0.75 },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    render(
      <RecommendationsView
        wishlistIds={new Set()}
        onSelectProduct={vi.fn()}
        onAddToCart={vi.fn()}
        onToggleWishlist={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Fallback")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Popular in the SmartReco AI catalog (cold-start fallback)"
        )
      ).toBeInTheDocument();
    });
  });

  it("surfaces API error messages on interaction tracking failures", async () => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            detail:
              "Purchase interactions are recorded automatically during order checkout.",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    await expect(recordInteraction(1, "purchase")).rejects.toThrow(
      "Purchase interactions are recorded automatically during order checkout."
    );
  });

  it("opens product detail modal with a single view interaction (no duplicate view+click)", async () => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");
    const recordedTypes: string[] = [];

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/auth/me")) {
          return new Response(JSON.stringify(MOCK_CUSTOMER), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/products/catalog")) {
          return new Response(
            JSON.stringify({
              items: MOCK_PRODUCTS,
              total: 1,
              page: 1,
              page_size: 9,
              total_pages: 1,
              categories: ["Audio"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/wishlist/")) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.endsWith("/cart/")) {
          return new Response(
            JSON.stringify({
              items: [],
              total_items: 0,
              subtotal: "0.00",
              total: "0.00",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/interactions/") && init?.method === "POST") {
          const parsed = JSON.parse(String(init.body));
          recordedTypes.push(parsed.interaction_type);
          return new Response(
            JSON.stringify({
              id: 1,
              user_id: MOCK_CUSTOMER.id,
              product_id: parsed.product_id,
              interaction_type: parsed.interaction_type,
              rating: null,
              created_at: new Date().toISOString(),
            }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/reviews/product/")) {
          return new Response(
            JSON.stringify({
              product_id: 1,
              average_rating: 4.5,
              review_count: 1,
              reviews: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/recommendations/similar/")) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }
    );

    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    const title = await screen.findByText("Wireless Headphones");
    fireEvent.click(title);

    await waitFor(() => {
      expect(
        screen.getByText("Customer Ratings & Reviews")
      ).toBeInTheDocument();
    });

    expect(recordedTypes).toEqual(["view"]);
  });

  it("displays cart stock warnings and disables checkout until resolved", () => {
    render(
      <CartView
        cart={{
          items: [
            {
              id: 1,
              product_id: 1,
              quantity: 5,
              line_total: "12495.00",
              available_stock: 2,
              stock_warning:
                "Only 2 unit(s) available in stock for Wireless Headphones (you have 5 in cart).",
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              product: { ...MOCK_PRODUCTS[0], stock: 2 },
            },
          ],
          total_items: 5,
          subtotal: "12495.00",
          total: "12495.00",
          removed_inactive_count: 1,
          has_stock_warnings: true,
          warnings: [
            "Removed 1 unavailable product(s) from your cart.",
            "Only 2 unit(s) available in stock for Wireless Headphones (you have 5 in cart).",
          ],
        }}
        loading={false}
        error=""
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onCheckout={vi.fn()}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Removed 1 unavailable product(s) from your cart."
    );
    expect(
      screen.getByRole("button", { name: "Resolve stock warnings to order" })
    ).toBeDisabled();
  });

  it("loads paginated users and triggers search/filter queries in UserManagement", async () => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: 2,
              full_name: "Alice Customer",
              email: "alice@example.com",
              role: "customer",
              is_active: true,
              created_at: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          page_size: 10,
          total_pages: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <UserManagement
        currentUser={{
          id: 1,
          full_name: "Admin User",
          email: "admin@example.com",
          role: "admin",
          is_active: true,
        }}
      />
    );

    expect(await screen.findByText("Alice Customer")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search users"), {
      target: { value: "alice" },
    });

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).includes("/users/paginated?search=alice")
        )
      ).toBe(true);
    });
  });
});
