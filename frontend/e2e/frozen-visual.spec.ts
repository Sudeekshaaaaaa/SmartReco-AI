import { expect, test, type Page } from "@playwright/test";

const MOCK_ADMIN = {
  id: 1,
  full_name: "Admin Baseline",
  email: "admin@smartreco.test",
  role: "admin",
  is_active: true,
};

const MOCK_CATALOG = {
  items: [
    {
      id: 1,
      name: "Noise-Cancelling Headphones",
      description: "Wireless over-ear headphones with adaptive noise cancellation.",
      category: "Audio",
      price: "12999.00",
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
      description: "Compact wireless mechanical keyboard with tactile switches.",
      category: "Peripherals",
      price: "6499.00",
      image_url: null,
      stock: 9,
      is_active: true,
      average_rating: 4.5,
      review_count: 11,
      interaction_count: 29,
    },
    {
      id: 3,
      name: "4K USB-C Studio Monitor",
      description: "27-inch IPS display with factory color calibration.",
      category: "Displays",
      price: "28999.00",
      image_url: null,
      stock: 5,
      is_active: true,
      average_rating: 4.8,
      review_count: 24,
      interaction_count: 61,
    },
  ],
  total: 3,
  page: 1,
  page_size: 9,
  total_pages: 1,
  categories: ["Audio", "Displays", "Peripherals"],
};

const MOCK_ANALYTICS = {
  total_users: 42,
  active_users: 38,
  inactive_users: 4,
  total_products: 24,
  out_of_stock_products: 2,
  total_categories: 3,
  total_interactions: 310,
  total_orders: 19,
  pending_orders: 4,
  confirmed_orders: 3,
  processing_orders: 2,
  shipped_orders: 3,
  delivered_orders: 6,
  cancelled_orders: 1,
  total_revenue: 148500,
  paid_revenue: 112000,
  pending_cod_amount: 36500,
  cancelled_order_amount: 4500,
  trend_granularity: "daily",
  interaction_distribution: [
    { name: "view", count: 160 },
    { name: "click", count: 72 },
    { name: "cart", count: 38 },
    { name: "purchase", count: 40 },
  ],
  interaction_trends: [
    { period: "2026-12-10", interactions: 24 },
    { period: "2026-12-11", interactions: 38 },
    { period: "2026-12-12", interactions: 51 },
    { period: "2026-12-13", interactions: 47 },
  ],
  monthly_sales_trends: [
    { period: "2026-11", orders: 8, revenue: 62000 },
    { period: "2026-12", orders: 11, revenue: 86500 },
  ],
  popular_categories: [
    { category: "Audio", interaction_count: 110, product_count: 8 },
    { category: "Peripherals", interaction_count: 95, product_count: 9 },
    { category: "Displays", interaction_count: 65, product_count: 7 },
  ],
  category_sales: [
    { category: "Audio", order_count: 9, units_sold: 15, revenue: 78000 },
    { category: "Displays", order_count: 5, units_sold: 6, revenue: 48500 },
    { category: "Peripherals", order_count: 5, units_sold: 11, revenue: 22000 },
  ],
  best_selling_products: [
    { product_id: 1, name: "Noise-Cancelling Headphones", category: "Audio", units_sold: 15, revenue: 78000 },
    { product_id: 2, name: "Ergonomic Mechanical Keyboard", category: "Peripherals", units_sold: 11, revenue: 22000 },
  ],
  most_viewed_products: [
    { product_id: 3, name: "4K USB-C Studio Monitor", category: "Displays", count: 61, average_rating: 4.8 },
    { product_id: 1, name: "Noise-Cancelling Headphones", category: "Audio", count: 42, average_rating: 4.7 },
  ],
  most_purchased_products: [
    { product_id: 1, name: "Noise-Cancelling Headphones", category: "Audio", count: 15, average_rating: 4.7 },
    { product_id: 2, name: "Ergonomic Mechanical Keyboard", category: "Peripherals", count: 11, average_rating: 4.5 },
  ],
  highest_rated_products: [
    { product_id: 3, name: "4K USB-C Studio Monitor", category: "Displays", count: 24, average_rating: 4.8 },
    { product_id: 1, name: "Noise-Cancelling Headphones", category: "Audio", count: 18, average_rating: 4.7 },
  ],
  recent_orders: [
    {
      id: 101,
      order_number: "SR-20261218-AB12CD",
      customer_name: "Aarav Sharma",
      total_amount: 12999,
      status: "delivered",
      payment_method: "cod",
      payment_status: "completed",
      created_at: "2026-12-18T10:00:00Z",
    },
  ],
  recommendation_usage: {
    total_requests: 85,
    total_items_recommended: 680,
    by_strategy: [
      { name: "hybrid", count: 62 },
      { name: "item_cf", count: 23 },
    ],
  },
};

async function installMocks(page: Page) {
  await page.route("**/*fonts.googleapis.com/**", (route) => route.abort());
  await page.route("**/*fonts.gstatic.com/**", (route) => route.abort());

  let loggedIn = false;

  await page.route("**/api/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes("/auth/login") && method === "POST") {
      loggedIn = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          access_token: "baseline-mock-jwt",
          token_type: "bearer",
          expires_in: 3600,
          user: MOCK_ADMIN,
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
        body: JSON.stringify(MOCK_ADMIN),
      });
    }

    if (url.includes("/products/catalog")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_CATALOG),
      });
    }

    if (url.includes("/analytics/overview")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_ANALYTICS),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

async function loginThroughUi(page: Page) {
  await page.getByPlaceholder("you@example.com").fill("admin@smartreco.test");
  await page.getByPlaceholder("Enter your password").fill("AdminPass12345");
  await page.getByRole("button", { name: "Sign in to your account" }).click();
  await expect(page.getByText("Welcome back, Admin!")).toBeVisible();
}

for (const vp of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test.describe(`Frozen UI Visual Regression (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test(`auth login & register - ${vp.name}`, async ({ page }) => {
      await installMocks(page);
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
      await expect(page).toHaveScreenshot(`frozen-auth-login-${vp.name}.png`, {
        fullPage: true,
        animations: "disabled",
        maxDiffPixels: 0,
        threshold: 0,
      });

      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
      await expect(page).toHaveScreenshot(`frozen-auth-register-${vp.name}.png`, {
        fullPage: true,
        animations: "disabled",
        maxDiffPixels: 0,
        threshold: 0,
      });
    });

    test(`dashboard & analytics - ${vp.name}`, async ({ page }) => {
      await installMocks(page);
      await page.goto("/");
      await loginThroughUi(page);

      await expect(page.getByText("Noise-Cancelling Headphones")).toBeVisible();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(250);
      await expect(page).toHaveScreenshot(`frozen-dashboard-${vp.name}.png`, {
        fullPage: true,
        animations: "disabled",
        maxDiffPixels: 0,
        threshold: 0,
      });

      if (vp.name === "mobile") {
        await page.getByRole("button", { name: "Open navigation menu" }).click();
      }
      await page.getByRole("button", { name: "Analytics", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Analytics Dashboard" })).toBeVisible();
      await expect(page.locator(".recharts-responsive-container").first()).toBeVisible();
      await page.mouse.move(0, 0);
      // Let Recharts SVG entry animations finish completely before snapshotting
      await page.waitForTimeout(2000);

      await expect(page).toHaveScreenshot(`frozen-analytics-${vp.name}.png`, {
        fullPage: true,
        animations: "disabled",
        maxDiffPixels: 0,
        threshold: 0,
      });
    });
  });
}
