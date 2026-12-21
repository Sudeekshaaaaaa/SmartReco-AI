# API Reference — SmartReco AI

All routes are mounted canonically under `/api/v1` (with backward-compatible `/api` aliases), plus `GET /` and `GET /health`.

## Health & Readiness
- `GET /health` and `GET /api/v1/health` — Verifies API availability and live database connectivity (`SELECT 1`), returning `200` (`database: "connected"`) or `503` (`database: "disconnected"`).

## Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Register customer account (`201`, `409` on duplicate email, rate-limited, `Cache-Control: no-store`).
- `POST /api/v1/auth/login` — Authenticate and receive JWT (`200`, `401` invalid credentials, `403` inactive account, rate-limited, `Cache-Control: no-store`).
- `GET /api/v1/auth/me` — Return active authenticated user profile (`200`, `Cache-Control: no-store`).
- `PUT / PATCH /api/v1/auth/me` — Update customer profile (`full_name`, `phone`, and default delivery address fields).
- `POST /api/v1/auth/logout` — Revoke current JWT `jti` (`200`).

## Users (`/api/v1/users`, Admin only)
- `GET /api/v1/users/` — List users with optional `search`, `role`, `is_active`, `page`, `page_size` (returns array for backward compatibility).
- `GET /api/v1/users/paginated` — Paginated user envelope (`items`, `total`, `page`, `page_size`, `total_pages`).
- `PATCH /api/v1/users/{user_id}/status` — Activate/deactivate user (self-deactivation blocked).
- `PATCH /api/v1/users/{user_id}/role` — Update role (`customer` / `admin`, self-demotion blocked).

## Products (`/api/v1/products`)
- `GET /api/v1/products/` — List active products (`search`, `category`, `sort_by`, `in_stock_only`, `page`, `page_size`).
- `GET /api/v1/products/catalog` — Paginated active catalog with `total`, `total_pages`, and `categories`.
- `GET /api/v1/products/categories` — Distinct active categories.
- `GET /api/v1/products/admin/all` — Admin catalog including inactive items.
- `GET /api/v1/products/{product_id}` — Active product detail with rating stats.
- `POST /api/v1/products/` — Create product (Admin, `409` on duplicate name).
- `PUT /api/v1/products/{product_id}` — Update product (Admin).
- `DELETE /api/v1/products/{product_id}` — Soft-delete/deactivate product (Admin).
- `PATCH /api/v1/products/{product_id}/reactivate` — Restore deactivated product (Admin).

## Interactions (`/api/v1/interactions`)
- `POST /api/v1/interactions/` — Record `view`, `click`, `wishlist`, `cart`, or `rating` (1–5), rate-limited, with 60s `view`/`click` dedup. Direct `purchase` creation is rejected (`400`).
- `GET /api/v1/interactions/` — Authenticated user's interaction history (optional `interaction_type`, `page`, `page_size`).
- `GET /api/v1/interactions/summary` — Per-type interaction counts for the current user.

## Recommendations & Evaluation (`/api/v1/recommendations`)
- `GET /api/v1/recommendations/` — Personalized recommendations (`limit`, `strategy=hybrid|user_cf|item_cf`, `similarity=cosine|pearson`) excluding already-interacted items, with `is_fallback`, `reason`, and `breakdown`.
- `GET /api/v1/recommendations/similar/{product_id}` — Item-based CF similar products with category/popularity fallback.
- `GET /api/v1/recommendations/evaluate` — Leak-free offline ML evaluation on live DB (`evaluation_scope: "live_database"`, `split_cutoff_timestamp`, Admin only).

## Wishlist, Cart, Orders & Reviews (`/api/v1/...`)
- `GET / POST / DELETE /api/v1/wishlist/` and `/api/v1/wishlist/{product_id}`
- `GET / POST / PUT / DELETE /api/v1/cart/` and `/api/v1/cart/{product_id}` — Auto-cleans inactive products and returns `unit_price`, `mrp_price`, `mrp_subtotal`, `discount_savings`, `shipping_charge`, `free_shipping_threshold`, `available_stock`, `stock_warning`, `has_stock_warnings`, and `warnings`.
- `POST / GET /api/v1/orders/`, `GET /api/v1/orders/admin/all`, `GET /api/v1/orders/admin/stats`, `GET /api/v1/orders/{order_id}`, `PATCH /api/v1/orders/{order_id}/status`, `PATCH /api/v1/orders/{order_id}/payment`, `POST /api/v1/orders/{order_id}/reorder` — Transactional checkout with `order_number`, `idempotency_key`, atomic stock updates, status transition enforcement, tracking history, COD collection workflow, and stock restoration on cancellation.
- `GET /api/v1/payments/config`, `POST /api/v1/payments/online/initiate`, `POST /api/v1/payments/online/verify`, `POST /api/v1/payments/webhook` — Payment capability discovery and HMAC-SHA256 verified Razorpay sandbox/live callbacks.
- `GET /api/v1/reviews/product/{product_id}`, `POST /api/v1/reviews/` (rate-limited), `PUT / DELETE /api/v1/reviews/{review_id}` (syncs/cleans rating interactions).

## Admin Analytics (`/api/v1/analytics`)
- `GET /api/v1/analytics/overview?granularity=daily|weekly|monthly` — Live DB metrics, order status breakdown, `paid_revenue` vs `pending_cod_amount` vs `cancelled_order_amount`, `best_selling_products`, `category_sales`, `recent_orders`, `monthly_sales_trends`, SQL-aggregated interaction trends, and recommendation usage stats.
