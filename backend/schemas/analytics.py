"""Admin analytics response schemas."""

from datetime import datetime

from pydantic import BaseModel


class NamedCount(BaseModel):
    name: str
    count: int


class TopProductMetric(BaseModel):
    product_id: int
    name: str
    category: str
    count: int
    average_rating: float | None = None


class BestSellingProductMetric(BaseModel):
    product_id: int
    name: str
    category: str
    units_sold: int
    revenue: float


class CategoryPopularityMetric(BaseModel):
    category: str
    product_count: int
    interaction_count: int


class CategorySalesMetric(BaseModel):
    category: str
    order_count: int
    units_sold: int
    revenue: float


class RecentOrderMetric(BaseModel):
    id: int
    order_number: str | None = None
    customer_name: str
    total_amount: float
    status: str
    payment_method: str
    payment_status: str
    created_at: datetime


class MonthlySalesTrendPoint(BaseModel):
    period: str
    orders: int
    revenue: float


class TrendPoint(BaseModel):
    period: str
    interactions: int


class RecommendationUsageStats(BaseModel):
    total_requests: int
    total_items_recommended: int
    by_strategy: list[NamedCount]


class AnalyticsOverviewResponse(BaseModel):
    """Comprehensive live database analytics payload."""

    total_users: int
    active_users: int
    inactive_users: int
    total_products: int
    out_of_stock_products: int
    total_categories: int
    total_interactions: int
    total_orders: int
    pending_orders: int = 0
    confirmed_orders: int = 0
    processing_orders: int = 0
    shipped_orders: int = 0
    delivered_orders: int = 0
    cancelled_orders: int = 0
    total_revenue: float
    paid_revenue: float = 0.0
    pending_cod_amount: float = 0.0
    cancelled_order_amount: float = 0.0
    interaction_distribution: list[NamedCount]
    most_viewed_products: list[TopProductMetric]
    most_purchased_products: list[TopProductMetric]
    highest_rated_products: list[TopProductMetric]
    best_selling_products: list[BestSellingProductMetric] = []
    popular_categories: list[CategoryPopularityMetric]
    category_sales: list[CategorySalesMetric] = []
    recent_orders: list[RecentOrderMetric] = []
    monthly_sales_trends: list[MonthlySalesTrendPoint] = []
    interaction_trends: list[TrendPoint]
    trend_granularity: str
    recommendation_usage: RecommendationUsageStats
