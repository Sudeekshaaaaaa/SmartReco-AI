import { expect, test, type Page } from "@playwright/test";

const MOCK_CUSTOMER = {
  id: 10,
  full_name: "Aarav Sharma",
  email: "aarav@example.com",
  role: "customer",
  is_active: true,
  phone: "9876543210",
  default_address_line1: "42 Indiranagar 100ft Rd",
  default_city: "Bengaluru",
  default_state: "Karnataka",
  default_postal_code: "560038",
  default_country: "India",
};

const PRODUCTS = [
  {
    id: 1,
    name: "Noise-Cancelling Headphones",
    brand: "Sony",
    description: "Wireless over-ear headphones with adaptive noise cancellation.",
    category: "Audio",
    price: "12999.00",
    discount_percentage: 20,
    image_url: null,
    stock: 14,
    is_active: true,
    average_rating: 4.7,
    review_count: 18,
    interaction_count: 42,
  },
  {
    id: 2,
    name: "Ergonomic Mechanical Keyboard",
    brand: "Keychron",
    description: "Compact wireless mechanical keyboard with tactile switches.",
    category: "Peripherals",
    price: "6499.00",
    discount_percentage: 10,
    image_url: null,
    stock: 9,
    is_active: true,
    average_rating: 4.5,
    review_count: 11,
    interaction_count: 29,
  },
];

async function installCustomerMocks(
  page: Page,
  options: { onlineConfigured?: boolean } = {}
) {
  await page.route("**/*fonts.googleapis.com/**", (route) => route.abort());
  await page.route("**/*fonts.gstatic.com/**", (route) => route.abort());

  let loggedIn = false;
  let cartItems: Array<{ product_id: number; quantity: number }> = [];
  const orders: Array<Record<string, unknown>> = [];

  const buildCartResponse = () => {
    const items = cartItems.map((ci, idx) => {
      const prod = PRODUCTS.find((p) => p.id === ci.product_id)!;
      const lineTotal = Number(prod.price) * ci.quantity;
      return {
        id: idx + 1,
        product_id: ci.product_id,
        quantity: ci.quantity,
        unit_price: prod.price,
        line_total: lineTotal.toFixed(2),
        available_stock: prod.stock,
        stock_warning: null,
        created_at: "2026-12-18T10:00:00Z",
        updated_at: "2026-12-18T10:00:00Z",
        product: prod,
      };
    });
    const subtotal = items.reduce((s, i) => s + Number(i.line_total), 0);
    const totalItems = items.reduce((s, i) => s + i.quantity, 0);
    const shipping = subtotal > 0 && subtotal < 999 ? 79 : 0;
    return {
      items,
      total_items: totalItems,
      subtotal: subtotal.toFixed(2),
      discount_savings: (totalItems * 1200).toFixed(2),
      shipping_charge: shipping.toFixed(2),
      free_shipping_threshold: "999.00",
      total: (subtotal + shipping).toFixed(2),
      has_stock_warnings: false,
      warnings: [],
    };
  };

  await page.route("**/api/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes("/auth/register") && method === "POST") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(MOCK_CUSTOMER),
      });
    }

    if (url.includes("/auth/login") && method === "POST") {
      loggedIn = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          access_token: "e2e-customer-jwt",
          token_type: "bearer",
          expires_in: 3600,
          user: MOCK_CUSTOMER,
        }),
      });
    }

    if (url.includes("/auth/me")) {
      if (!loggedIn) {
        return route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Not authenticated" }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_CUSTOMER),
      });
    }

    if (url.includes("/products/catalog")) {
      const parsed = new URL(url);
      const search = (parsed.searchParams.get("search") || "").toLowerCase();
      const cat = parsed.searchParams.get("category") || "";
      const filtered = PRODUCTS.filter((p) => {
        if (cat && cat !== "All" && p.category !== cat) return false;
        if (search && !p.name.toLowerCase().includes(search)) return false;
        return true;
      });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: filtered,
          total: filtered.length,
          page: 1,
          page_size: 9,
          total_pages: 1,
          categories: ["Audio", "Peripherals"],
        }),
      });
    }

    if (url.includes("/wishlist/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }

    if (url.includes("/reviews/product/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          product_id: 1,
          average_rating: 4.7,
          review_count: 1,
          reviews: [
            {
              id: 1,
              user_id: 99,
              user_name: "Priya N",
              product_id: 1,
              rating: 5,
              comment: "Crystal clear ANC audio.",
              created_at: "2026-12-18T10:00:00Z",
              updated_at: "2026-12-18T10:00:00Z",
            },
          ],
        }),
      });
    }

    if (url.includes("/recommendations/similar/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            product: PRODUCTS[1],
            recommendation_score: 0.85,
            strategy: "item_cf",
            is_fallback: false,
            reason: "Customers who viewed Noise-Cancelling Headphones also viewed this",
            breakdown: { user_cf: 0, item_cf: 0.85, popularity: 0.4 },
          },
        ]),
      });
    }

    if (url.includes("/interactions/") && method === "POST") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: 1,
          user_id: 10,
          product_id: 1,
          interaction_type: "view",
          rating: null,
          created_at: "2026-12-18T10:00:00Z",
        }),
      });
    }

    if (url.includes("/cart/") && method === "POST") {
      const body = route.request().postDataJSON() as {
        product_id: number;
        quantity: number;
      };
      const existing = cartItems.find((i) => i.product_id === body.product_id);
      if (existing) {
        existing.quantity += body.quantity;
      } else {
        cartItems.push({ product_id: body.product_id, quantity: body.quantity });
      }
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(buildCartResponse()),
      });
    }

    if (url.includes("/cart/") && method === "PUT") {
      const pid = Number(url.split("/").filter(Boolean).pop());
      const body = route.request().postDataJSON() as { quantity: number };
      const existing = cartItems.find((i) => i.product_id === pid);
      if (existing) existing.quantity = body.quantity;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildCartResponse()),
      });
    }

    if (url.includes("/cart/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildCartResponse()),
      });
    }

    if (url.includes("/payments/config")) {
      const configured = Boolean(options.onlineConfigured);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          cod_enabled: true,
          online_payment_configured: configured,
          provider: configured ? "razorpay" : null,
          mode: configured ? "sandbox" : "unconfigured",
          key_id: configured ? "rzp_test_e2e_key" : null,
          message: configured
            ? "Razorpay (sandbox) online payment and Cash on Delivery (COD) are available."
            : "Online payment gateway is not configured in this environment. Cash on Delivery (COD) is active.",
        }),
      });
    }

    if (url.includes("/orders/") && method === "POST") {
      const cartSnap = buildCartResponse();
      const newOrder = {
        id: 101,
        order_number: "SR-20261218-E2E001",
        user_id: 10,
        customer_name: MOCK_CUSTOMER.full_name,
        customer_email: MOCK_CUSTOMER.email,
        status: "pending",
        subtotal_amount: cartSnap.subtotal,
        discount_amount: cartSnap.discount_savings,
        shipping_charge: cartSnap.shipping_charge,
        total_amount: cartSnap.total,
        payment_method: "cod",
        payment_status: "pending",
        recipient_name: MOCK_CUSTOMER.full_name,
        recipient_phone: MOCK_CUSTOMER.phone,
        recipient_email: MOCK_CUSTOMER.email,
        shipping_address: "42 Indiranagar 100ft Rd, Bengaluru, Karnataka, 560038, India",
        notes: null,
        created_at: "2026-12-18T12:00:00Z",
        updated_at: "2026-12-18T12:00:00Z",
        items: cartSnap.items.map((item) => ({
          id: item.id,
          product_id: item.product_id,
          product_name_snapshot: item.product.name,
          product_brand_snapshot: item.product.brand,
          product_category_snapshot: item.product.category,
          unit_price_snapshot: item.unit_price,
          quantity: item.quantity,
          line_total: item.line_total,
        })),
        status_history: [
          {
            id: 1,
            from_status: null,
            to_status: "pending",
            changed_by_user_id: 10,
            note: "Order placed via Cash on Delivery (COD)",
            created_at: "2026-12-18T12:00:00Z",
          },
        ],
      };
      orders.unshift(newOrder);
      cartItems = [];
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(newOrder),
      });
    }

    if (url.match(/\/orders\/\d+\/status/) && method === "PATCH") {
      if (orders[0]) {
        orders[0].status = "cancelled";
        orders[0].payment_status = "cancelled";
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(orders[0]),
      });
    }

    if (url.match(/\/orders\/\d+$/)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(orders[0]),
      });
    }

    if (url.includes("/orders/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(orders),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

test.describe("Customer E-Commerce Functional & Visual Suite", () => {
  test("full shopping flow: register, dashboard, catalogue filter, product details, cart, checkout, confirmation, order history", async ({
    page,
  }) => {
    await installCustomerMocks(page, { onlineConfigured: false });
    await page.goto("/");

    // Registration flow
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByPlaceholder("Enter your full name").fill("Aarav Sharma");
    await page.getByPlaceholder("you@example.com").fill("aarav@example.com");
    await page.getByPlaceholder("Enter your password").fill("CustomerPass123");
    await page.getByRole("button", { name: "Create your account" }).click();

    await expect(page.getByText("Welcome back, Aarav!")).toBeVisible();
    await expect(page).toHaveScreenshot("customer-dashboard-desktop.png", {
      fullPage: true,
      animations: "disabled",
      maxDiffPixels: 0,
      threshold: 0,
    });

    // Explore catalogue & filter
    await page.getByRole("button", { name: "Explore products" }).click();
    await page
      .getByPlaceholder("Search products by name, category, or description...")
      .fill("Headphones");
    await expect(page.getByText("Noise-Cancelling Headphones")).toBeVisible();

    // Open modal -> Full details page
    await page.getByText("Noise-Cancelling Headphones").click();
    await expect(page.getByText("Customer Ratings & Reviews")).toBeVisible();
    await page.getByRole("button", { name: "Full details page" }).click();
    await expect(page.getByText("Crystal clear ANC audio.")).toBeVisible();
    await expect(page).toHaveScreenshot("customer-product-details-desktop.png", {
      fullPage: true,
      animations: "disabled",
      maxDiffPixels: 0,
      threshold: 0,
    });

    // Add to cart -> Cart view
    await page.getByRole("button", { name: "Add to cart" }).click();
    await page.getByRole("button", { name: "Open shopping cart" }).click();
    await expect(page.getByText("You unlocked FREE shipping!")).toBeVisible();
    await expect(page).toHaveScreenshot("customer-cart-desktop.png", {
      fullPage: true,
      animations: "disabled",
      maxDiffPixels: 0,
      threshold: 0,
    });

    // Checkout (Online Payment marked Not Configured, COD active)
    await page.getByRole("button", { name: /Proceed to checkout/i }).click();
    await expect(
      page.getByText("Not Configured", { exact: true })
    ).toBeVisible();
    await expect(page).toHaveScreenshot("customer-checkout-desktop.png", {
      fullPage: true,
      animations: "disabled",
      maxDiffPixels: 0,
      threshold: 0,
    });

    // Place COD order -> Confirmation
    await page.getByRole("button", { name: /Confirm COD order/i }).click();
    await expect(page.getByText("Thank you for your purchase!")).toBeVisible();
    await expect(
      page.getByText("SR-20261218-E2E001").first()
    ).toBeVisible();
    await expect(page).toHaveScreenshot(
      "customer-order-confirmation-desktop.png",
      {
        fullPage: true,
        animations: "disabled",
        maxDiffPixels: 0,
        threshold: 0,
      }
    );

    // Order History & Order Details tracking timeline
    await page.getByRole("main").getByRole("button", { name: "My orders" }).click();
    await expect(page.getByText("SR-20261218-E2E001").first()).toBeVisible();
    await expect(page).toHaveScreenshot("customer-orders-history-desktop.png", {
      fullPage: true,
      animations: "disabled",
      maxDiffPixels: 0,
      threshold: 0,
    });

    await page.getByRole("button", { name: "View details" }).click();
    await expect(page.getByText("Order Tracking Timeline")).toBeVisible();
    await page.getByRole("button", { name: "Cancel order" }).click();
    await expect(page.getByText("Order Cancelled")).toBeVisible();
  });

  test("razorpay sandbox checkout flow verifies signature and confirms online order", async ({
    page,
  }) => {
    await installCustomerMocks(page, { onlineConfigured: true });

    await page.route("**/payments/online/initiate", async (route) => {
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          order: {
            id: 202,
            order_number: "SR-20261218-RZP202",
            user_id: 10,
            status: "pending",
            subtotal_amount: "12999.00",
            discount_amount: "1200.00",
            shipping_charge: "0.00",
            total_amount: "12999.00",
            payment_method: "online",
            payment_status: "pending",
            shipping_address: "42 Indiranagar 100ft Rd, Bengaluru, Karnataka, 560038, India",
            notes: null,
            created_at: "2026-12-18T12:00:00Z",
            updated_at: "2026-12-18T12:00:00Z",
            items: [
              {
                id: 1,
                product_id: 1,
                product_name_snapshot: "Noise-Cancelling Headphones",
                unit_price_snapshot: "12999.00",
                quantity: 1,
                line_total: "12999.00",
              },
            ],
            status_history: [],
          },
          provider: "razorpay",
          mode: "sandbox",
          key_id: "rzp_test_e2e_key",
          gateway_order_id: "order_rzp_e2e_202",
          amount: "12999.00",
          amount_paise: 1299900,
          currency: "INR",
        }),
      });
    });

    await page.route("**/payments/online/verify", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: 202,
          order_number: "SR-20261218-RZP202",
          user_id: 10,
          status: "confirmed",
          subtotal_amount: "12999.00",
          discount_amount: "1200.00",
          shipping_charge: "0.00",
          total_amount: "12999.00",
          payment_method: "online",
          payment_status: "completed",
          recipient_name: "Aarav Sharma",
          recipient_phone: "9876543210",
          shipping_address: "42 Indiranagar 100ft Rd, Bengaluru, Karnataka, 560038, India",
          notes: null,
          created_at: "2026-12-18T12:00:00Z",
          updated_at: "2026-12-18T12:00:00Z",
          items: [
            {
              id: 1,
              product_id: 1,
              product_name_snapshot: "Noise-Cancelling Headphones",
              unit_price_snapshot: "12999.00",
              quantity: 1,
              line_total: "12999.00",
            },
          ],
          status_history: [],
        }),
      });
    });

    await page.addInitScript(() => {
      // Stub Razorpay SDK in browser so test runs offline deterministically
      (window as unknown as Record<string, unknown>).Razorpay = class {
        private opts: {
          handler: (r: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => void;
        };
        constructor(opts: {
          handler: (r: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => void;
        }) {
          this.opts = opts;
        }
        on() {}
        open() {
          this.opts.handler({
            razorpay_order_id: "order_rzp_e2e_202",
            razorpay_payment_id: "pay_rzp_e2e_999",
            razorpay_signature: "verified_e2e_hmac",
          });
        }
      };
    });

    await page.goto("/");
    await page.getByPlaceholder("you@example.com").fill("aarav@example.com");
    await page.getByPlaceholder("Enter your password").fill("CustomerPass123");
    await page.getByRole("button", { name: "Sign in to your account" }).click();
    await expect(page.getByText("Welcome back, Aarav!")).toBeVisible();

    await page.getByRole("button", { name: "Add to cart" }).first().click();
    await page.getByRole("button", { name: "Open shopping cart" }).click();
    await page.getByRole("button", { name: /Proceed to checkout/i }).click();

    await expect(page.getByText("Sandbox Ready")).toBeVisible();
    await page.getByRole("radio", { name: /Online Payment/i }).click();
    await page.getByRole("button", { name: /Pay online \(Razorpay\)/i }).click();

    await expect(page.getByText("Thank you for your purchase!")).toBeVisible();
    await expect(page.getByText("SR-20261218-RZP202").first()).toBeVisible();
    await expect(page.getByText("ONLINE · Paid")).toBeVisible();
  });
});
