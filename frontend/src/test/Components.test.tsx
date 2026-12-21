import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsDashboard } from "../components/AnalyticsDashboard";
import { InteractionHistoryView } from "../components/InteractionHistoryView";
import { OrdersView } from "../components/OrdersView";
import { ProductDetailModal } from "../components/ProductDetailModal";
import { ProductImage } from "../components/ProductImage";
import { ProductManagement } from "../components/ProductManagement";
import { WishlistView } from "../components/WishlistView";
import type { Product, UserData } from "../types";

const CUSTOMER: UserData = {
  id: 10,
  full_name: "Alice Customer",
  email: "alice@example.com",
  role: "customer",
  is_active: true,
};

const ADMIN: UserData = {
  id: 1,
  full_name: "Admin User",
  email: "admin@example.com",
  role: "admin",
  is_active: true,
};

const SAMPLE_PRODUCT: Product = {
  id: 1,
  name: "Studio Monitor",
  description: "27-inch calibrated IPS display",
  category: "Displays",
  price: "18999.00",
  image_url: "https://example.com/broken.jpg",
  stock: 5,
  is_active: true,
  average_rating: 4.5,
  review_count: 2,
  interaction_count: 9,
};

describe("SmartReco AI Component & Hook Coverage", () => {
  beforeEach(() => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("ProductImage uses lazy loading and falls back to SVG icon when image fails to load", () => {
    const { container } = render(
      <ProductImage src="https://example.com/missing.png" alt="Broken Item" />
    );
    const img = screen.getByRole("img", { name: "Broken Item" });
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute("loading", "lazy");

    fireEvent.error(img);
    expect(screen.queryByRole("img", { name: "Broken Item" })).toBeNull();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("ProductDetailModal displays clear error states when reviews or similar products fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/interactions/")) {
          return new Response(
            JSON.stringify({
              id: 1,
              user_id: 10,
              product_id: 1,
              interaction_type: "view",
              rating: null,
              created_at: new Date().toISOString(),
            }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/reviews/product/")) {
          return new Response(
            JSON.stringify({ detail: "Reviews service unavailable." }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/recommendations/similar/")) {
          return new Response(
            JSON.stringify({ detail: "Similar engine timeout." }),
            { status: 504, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    render(
      <ProductDetailModal
        product={SAMPLE_PRODUCT}
        user={CUSTOMER}
        inWishlist={false}
        onClose={vi.fn()}
        onAddToCart={vi.fn(async () => {})}
        onToggleWishlist={vi.fn(async () => {})}
        onSelectProduct={vi.fn()}
        onReviewChanged={vi.fn()}
      />
    );

    expect(
      await screen.findByText("Reviews service unavailable.")
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Similar engine timeout.")
    ).toBeInTheDocument();
  });

  it("WishlistView renders saved items and triggers add/remove actions", () => {
    const onAddToCart = vi.fn();
    const onRemove = vi.fn();

    render(
      <WishlistView
        items={[
          {
            id: 7,
            user_id: 10,
            product_id: 1,
            created_at: new Date().toISOString(),
            product: SAMPLE_PRODUCT,
          },
        ]}
        loading={false}
        error=""
        onSelectProduct={vi.fn()}
        onAddToCart={onAddToCart}
        onRemove={onRemove}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(onAddToCart).toHaveBeenCalledWith(SAMPLE_PRODUCT);

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it("OrdersView loads customer orders and supports cancelling pending order", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/orders/")) {
          return new Response(
            JSON.stringify([
              {
                id: 55,
                user_id: 10,
                status: "pending",
                total_amount: "18999.00",
                shipping_address: "MG Road",
                notes: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                items: [
                  {
                    id: 1,
                    product_id: 1,
                    product_name_snapshot: "Studio Monitor",
                    unit_price_snapshot: "18999.00",
                    quantity: 1,
                    line_total: "18999.00",
                  },
                ],
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/orders/55/status") && init?.method === "PATCH") {
          return new Response(
            JSON.stringify({
              id: 55,
              user_id: 10,
              status: "cancelled",
              total_amount: "18999.00",
              shipping_address: "MG Road",
              notes: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              items: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const onOrderUpdated = vi.fn();
    render(<OrdersView user={CUSTOMER} onOrderUpdated={onOrderUpdated} />);

    expect(await screen.findByText("Order #55")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));

    expect(
      await screen.findByText('Order #55 updated to "cancelled".')
    ).toBeInTheDocument();
    expect(onOrderUpdated).toHaveBeenCalledTimes(1);
  });

  it("ProductManagement loads admin catalog and creates a product", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/products/admin/all")) {
          return new Response(
            JSON.stringify({
              items: [SAMPLE_PRODUCT],
              total: 1,
              page: 1,
              page_size: 9,
              total_pages: 1,
              categories: ["Displays"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/products/") && init?.method === "POST") {
          return new Response(
            JSON.stringify({ ...SAMPLE_PRODUCT, id: 2, name: "USB-C Dock" }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const onCatalogUpdated = vi.fn();
    render(
      <ProductManagement
        user={ADMIN}
        onSelectProduct={vi.fn()}
        onCatalogUpdated={onCatalogUpdated}
      />
    );

    expect(await screen.findByText("Studio Monitor")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ Add product" }));

    fireEvent.change(screen.getByPlaceholderText("Enter product name"), {
      target: { value: "USB-C Dock" },
    });
    fireEvent.change(screen.getByPlaceholderText("Example: Electronics"), {
      target: { value: "Accessories" },
    });
    fireEvent.change(screen.getByPlaceholderText("Describe the product"), {
      target: { value: "Multi-port aluminum hub" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter price"), {
      target: { value: "2499" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    expect(
      await screen.findByText("Product added successfully.")
    ).toBeInTheDocument();
    expect(onCatalogUpdated).toHaveBeenCalledTimes(1);
  });

  it("InteractionHistoryView renders summary and activity rows", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/interactions/summary")) {
          return new Response(
            JSON.stringify({
              total_interactions: 3,
              by_type: { view: 1, purchase: 1, rating: 1 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify([
            {
              id: 1,
              user_id: 10,
              product_id: 1,
              interaction_type: "purchase",
              rating: null,
              created_at: new Date().toISOString(),
              product_name: "Studio Monitor",
              product_category: "Displays",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    render(<InteractionHistoryView />);
    expect(await screen.findByText("Studio Monitor")).toBeInTheDocument();
    expect(screen.getByText("TOTAL RECORDED EVENTS")).toBeInTheDocument();
  });

  it("AnalyticsDashboard renders live counts and runs ML evaluation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/analytics/overview")) {
          return new Response(
            JSON.stringify({
              total_users: 12,
              active_users: 12,
              inactive_users: 0,
              total_products: 4,
              out_of_stock_products: 0,
              total_categories: 2,
              total_interactions: 14,
              total_orders: 0,
              total_revenue: 0,
              interaction_distribution: [],
              most_viewed_products: [],
              most_purchased_products: [],
              highest_rated_products: [],
              popular_categories: [],
              interaction_trends: [],
              trend_granularity: "daily",
              recommendation_usage: {
                total_requests: 4,
                total_items_recommended: 16,
                by_strategy: [],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/recommendations/evaluate")) {
          return new Response(
            JSON.stringify({
              status: "insufficient_data",
              evaluation_scope: "live_database",
              k: 5,
              message: "Need at least 2 customers with 2+ items.",
              dataset: { total_interaction_records: 8 },
              strategies: {},
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    render(<AnalyticsDashboard />);
    expect(await screen.findByText("TOTAL INTERACTIONS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run Evaluation (K=5)" }));
    expect(
      await screen.findByText("Need at least 2 customers with 2+ items.")
    ).toBeInTheDocument();
  });
});
