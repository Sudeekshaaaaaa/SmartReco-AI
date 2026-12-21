# Database Schema — SmartReco AI

Managed via Alembic migrations in `backend/database/migrations/versions/`:
1. `0001_initial_baseline` — baseline `users`, `products`, `interactions`
2. `0002_add_updated_at_and_indexes` — `updated_at` columns and composite query indexes
3. `0003_add_commerce_and_ml_tables` — `wishlist_items`, `cart_items`, `orders`, `order_items`, `reviews`, `recommendation_logs`
4. `0004_indexes_and_constraints` — composite query indexes (`ix_users_role_active`, `ix_products_active_category`, `ix_orders_user_created`) and `CHECK` constraints for valid ratings (`1..5`), non-negative stock (`stock >= 0`), and positive cart quantity (`quantity >= 1`)
5. `0005_add_product_brand_and_discount` — `brand` (`VARCHAR(100)`, indexed) and `discount_percentage` (`INTEGER`, default `0`, `CHECK (discount_percentage >= 0 AND discount_percentage <= 90)`) on `products`
6. `0006_enterprise_orders_payments_profiles` — profile/default address fields on `users`, enterprise checkout/pricing/shipping/payment snapshots and `idempotency_key` + `order_number` on `orders`, richer item snapshots on `order_items`, `order_status_history` table, and `payments` table

## Tables

| Table | Key Columns | Constraints & Indexes |
|---|---|---|
| `users` | `id`, `full_name`, `email`, `hashed_password`, `role`, `is_active`, `phone`, `default_address_line1`, `default_address_line2`, `default_city`, `default_state`, `default_postal_code`, `default_country`, `created_at`, `updated_at` | `email` unique index; composite index `(role, is_active)` |
| `products` | `id`, `name`, `brand`, `description`, `category`, `price`, `discount_percentage`, `image_url`, `stock`, `is_active`, `created_at`, `updated_at` | Indexes on `name`, `brand`, `category`, `is_active`, `(is_active, category)`; `CHECK (stock >= 0)`, `CHECK (discount_percentage >= 0 AND discount_percentage <= 90)` |
| `interactions` | `id`, `user_id`, `product_id`, `interaction_type`, `rating`, `created_at` | FKs `CASCADE`; indexes `(user_id, product_id, interaction_type)`, `created_at`; `CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5))` |
| `wishlist_items` | `id`, `user_id`, `product_id`, `created_at` | Unique `(user_id, product_id)`, FKs `CASCADE` |
| `cart_items` | `id`, `user_id`, `product_id`, `quantity`, `created_at`, `updated_at` | Unique `(user_id, product_id)`, FKs `CASCADE`; `CHECK (quantity >= 1)` |
| `orders` | `id`, `order_number`, `user_id`, `idempotency_key`, `status`, `subtotal_amount`, `discount_amount`, `shipping_charge`, `total_amount`, `payment_method`, `payment_status`, `recipient_*`, `address_*`, `city`, `state`, `postal_code`, `country`, `shipping_address`, `notes`, `created_at`, `updated_at` | Unique `order_number`, Unique `(user_id, idempotency_key)`, FK `user_id` `CASCADE`, indexes `status`, `payment_status`, `created_at`, `(user_id, created_at)`, `CHECK (total_amount >= 0)` |
| `order_items` | `id`, `order_id`, `product_id`, `product_name_snapshot`, `product_brand_snapshot`, `product_category_snapshot`, `product_image_snapshot`, `mrp_snapshot`, `discount_percentage_snapshot`, `unit_price_snapshot`, `quantity`, `line_total` | FK `order_id` `CASCADE`, FK `product_id` `RESTRICT` |
| `order_status_history` | `id`, `order_id`, `from_status`, `to_status`, `changed_by_user_id`, `note`, `created_at` | FK `order_id` `CASCADE`, FK `changed_by_user_id` `SET NULL`, index `order_id` |
| `payments` | `id`, `order_id`, `user_id`, `payment_method`, `provider`, `gateway_order_id`, `gateway_payment_id`, `amount`, `currency`, `status`, `signature_verified`, `failure_reason`, `verified_at`, `created_at`, `updated_at` | Unique `order_id`, Unique `gateway_payment_id`, FKs `CASCADE`, `CHECK (amount >= 0)`; never stores card numbers or CVV |
| `reviews` | `id`, `user_id`, `product_id`, `rating`, `comment`, `created_at`, `updated_at` | Unique `(user_id, product_id)`, FKs `CASCADE`; `CHECK (rating >= 1 AND rating <= 5)` |
| `recommendation_logs` | `id`, `user_id`, `strategy`, `context_product_id`, `recommended_count`, `created_at` | FK `user_id` `SET NULL`, indexes on `strategy`, `created_at` |
