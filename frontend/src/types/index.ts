export type UserRole = "admin" | "customer";

export interface UserData {
  id: number;
  full_name: string;
  email: string;
  role: UserRole | string;
  is_active: boolean;
  phone?: string | null;
  default_address_line1?: string | null;
  default_address_line2?: string | null;
  default_city?: string | null;
  default_state?: string | null;
  default_postal_code?: string | null;
  default_country?: string | null;
  created_at?: string;
}

export interface UserProfileUpdateInput {
  full_name?: string;
  phone?: string | null;
  default_address_line1?: string | null;
  default_address_line2?: string | null;
  default_city?: string | null;
  default_state?: string | null;
  default_postal_code?: string | null;
  default_country?: string | null;
}

export interface ManagedUser extends UserData {
  created_at: string;
  updated_at?: string | null;
}

export interface UserListResponse {
  items: ManagedUser[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: UserData;
}

export interface Product {
  id: number;
  name: string;
  brand?: string | null;
  description: string;
  category: string;
  price: string;
  discount_percentage?: number;
  image_url: string | null;
  stock: number;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  average_rating?: number | null;
  review_count?: number;
  interaction_count?: number;
}

export interface ProductCatalogResponse {
  items: Product[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  categories: string[];
}

export interface ProductInput {
  name: string;
  brand?: string | null;
  description: string;
  category: string;
  price: number;
  discount_percentage?: number;
  image_url: string | null;
  stock: number;
}

export type ProductUpdate = Partial<ProductInput> & {
  is_active?: boolean;
};

export type InteractionType =
  | "view"
  | "click"
  | "wishlist"
  | "cart"
  | "purchase"
  | "rating"
  | "review";

export interface InteractionRecord {
  id: number;
  user_id: number;
  product_id: number;
  interaction_type: InteractionType;
  rating: number | null;
  created_at: string;
  product_name?: string | null;
  product_category?: string | null;
}

export interface InteractionSummary {
  total_interactions: number;
  by_type: Record<string, number>;
}

export interface ScoreBreakdown {
  user_cf: number;
  item_cf: number;
  popularity: number;
}

export interface RecommendationItem {
  product: Product;
  recommendation_score: number;
  strategy: string;
  is_fallback: boolean;
  reason: string;
  breakdown: ScoreBreakdown;
}

export interface WishlistItem {
  id: number;
  user_id: number;
  product_id: number;
  created_at: string;
  product: Product;
}

export interface CartItem {
  id: number;
  product_id: number;
  quantity: number;
  unit_price?: string;
  mrp_price?: string | null;
  line_total: string;
  available_stock?: number;
  stock_warning?: string | null;
  created_at: string;
  updated_at: string;
  product: Product;
}

export interface CartSummary {
  items: CartItem[];
  total_items: number;
  subtotal: string;
  mrp_subtotal?: string;
  discount_savings?: string;
  shipping_charge?: string;
  free_shipping_threshold?: string;
  total: string;
  removed_inactive_count?: number;
  has_stock_warnings?: boolean;
  warnings?: string[];
}

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled";

export type PaymentMethod = "cod" | "online";
export type PaymentStatus =
  | "pending"
  | "completed"
  | "failed"
  | "refunded"
  | "cancelled";

export interface OrderItem {
  id: number;
  product_id: number;
  product_name_snapshot: string;
  product_brand_snapshot?: string | null;
  product_category_snapshot?: string | null;
  product_image_snapshot?: string | null;
  mrp_snapshot?: string | null;
  discount_percentage_snapshot?: number;
  unit_price_snapshot: string;
  quantity: number;
  line_total: string;
}

export interface OrderStatusHistoryEntry {
  id: number;
  from_status: string | null;
  to_status: string;
  changed_by_user_id: number | null;
  note: string | null;
  created_at: string;
}

export interface PaymentSummary {
  id: number;
  payment_method: string;
  provider: string;
  gateway_order_id?: string | null;
  gateway_payment_id?: string | null;
  amount: string;
  currency: string;
  status: PaymentStatus;
  signature_verified: boolean;
  failure_reason?: string | null;
  verified_at?: string | null;
  created_at: string;
}

export interface OrderRecord {
  id: number;
  order_number?: string | null;
  user_id: number;
  customer_name?: string | null;
  customer_email?: string | null;
  status: OrderStatus;
  subtotal_amount?: string;
  discount_amount?: string;
  shipping_charge?: string;
  total_amount: string;
  payment_method?: PaymentMethod | string;
  payment_status?: PaymentStatus | string;
  recipient_name?: string | null;
  recipient_phone?: string | null;
  recipient_email?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
  shipping_address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  status_history?: OrderStatusHistoryEntry[];
  payment?: PaymentSummary | null;
}

export interface CheckoutPayload {
  recipient_name?: string;
  recipient_phone?: string;
  recipient_email?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  shipping_address?: string;
  payment_method: PaymentMethod;
  idempotency_key?: string;
  notes?: string;
}

export interface ReorderResult {
  cart: CartSummary;
  added_count: number;
  skipped_items: string[];
}

export interface AdminOrderStats {
  total_orders: number;
  pending_orders: number;
  confirmed_orders: number;
  processing_orders: number;
  shipped_orders: number;
  delivered_orders: number;
  cancelled_orders: number;
  total_revenue: number;
  paid_revenue: number;
  pending_cod_amount: number;
}

export interface PaymentConfig {
  cod_enabled: boolean;
  online_payment_configured: boolean;
  provider: string | null;
  mode: string;
  key_id: string | null;
  message: string;
}

export interface OnlinePaymentInitiateResponse {
  order: OrderRecord;
  provider: string;
  mode: string;
  key_id: string;
  gateway_order_id: string;
  amount: string;
  amount_paise: number;
  currency: string;
}

export interface ReviewRecord {
  id: number;
  user_id: number;
  user_name?: string | null;
  product_id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductReviewsSummary {
  product_id: number;
  average_rating: number | null;
  review_count: number;
  reviews: ReviewRecord[];
}

export interface NamedCount {
  name: string;
  count: number;
}

export interface TopProductMetric {
  product_id: number;
  name: string;
  category: string;
  count: number;
  average_rating: number | null;
}

export interface BestSellingProductMetric {
  product_id: number;
  name: string;
  category: string;
  units_sold: number;
  revenue: number;
}

export interface CategoryPopularityMetric {
  category: string;
  product_count: number;
  interaction_count: number;
}

export interface CategorySalesMetric {
  category: string;
  order_count: number;
  units_sold: number;
  revenue: number;
}

export interface RecentOrderMetric {
  id: number;
  order_number: string | null;
  customer_name: string;
  total_amount: number;
  status: string;
  payment_method: string;
  payment_status: string;
  created_at: string;
}

export interface MonthlySalesTrendPoint {
  period: string;
  orders: number;
  revenue: number;
}

export interface TrendPoint {
  period: string;
  interactions: number;
}

export interface AnalyticsOverview {
  total_users: number;
  active_users: number;
  inactive_users: number;
  total_products: number;
  out_of_stock_products: number;
  total_categories: number;
  total_interactions: number;
  total_orders: number;
  pending_orders?: number;
  confirmed_orders?: number;
  processing_orders?: number;
  shipped_orders?: number;
  delivered_orders?: number;
  cancelled_orders?: number;
  total_revenue: number;
  paid_revenue?: number;
  pending_cod_amount?: number;
  cancelled_order_amount?: number;
  interaction_distribution: NamedCount[];
  most_viewed_products: TopProductMetric[];
  most_purchased_products: TopProductMetric[];
  highest_rated_products: TopProductMetric[];
  best_selling_products?: BestSellingProductMetric[];
  popular_categories: CategoryPopularityMetric[];
  category_sales?: CategorySalesMetric[];
  recent_orders?: RecentOrderMetric[];
  monthly_sales_trends?: MonthlySalesTrendPoint[];
  interaction_trends: TrendPoint[];
  trend_granularity: string;
  recommendation_usage: {
    total_requests: number;
    total_items_recommended: number;
    by_strategy: NamedCount[];
  };
}

export interface EvaluationReport {
  status: string;
  evaluation_scope?: string;
  k: number;
  split_strategy?: string | null;
  split_cutoff_timestamp?: string | null;
  evaluated_users?: number | null;
  message?: string | null;
  dataset: Record<string, number>;
  strategies: Record<string, Record<string, number>>;
}

export interface RecentlyViewedItem {
  id: number;
  product_id: number;
  view_count: number;
  first_viewed_at: string;
  last_viewed_at: string;
  product: Product;
}

export interface RecentlyViewedListResponse {
  items: RecentlyViewedItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ClearHistoryResponse {
  cleared_count: number;
  message: string;
}

export interface ProductCompareItem {
  product: Product;
  mrp_price: string | null;
  availability_status: string;
  specification_highlights: string[];
}

export interface ProductCompareFieldDiff {
  field: string;
  label: string;
  has_difference: boolean;
  values: Record<number, string | null>;
}

export interface ProductCompareResponse {
  items: ProductCompareItem[];
  differences: ProductCompareFieldDiff[];
  lowest_price_product_id: number | null;
  highest_rated_product_id: number | null;
  highest_discount_product_id: number | null;
}
