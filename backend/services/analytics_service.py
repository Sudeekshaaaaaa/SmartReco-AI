"""Live database analytics service for the Admin dashboard."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models.interaction import Interaction
from backend.models.order import Order, OrderItem
from backend.models.product import Product
from backend.models.recommendation_log import RecommendationLog
from backend.models.review import Review
from backend.models.user import User


def _trend_period_expression(db: Session, column, granularity: str):
    """Build a dialect-aware SQL expression for daily/weekly/monthly bucketing."""
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        fmt = {
            "monthly": "YYYY-MM",
            "weekly": 'IYYY-"W"IW',
            "daily": "YYYY-MM-DD",
        }.get(granularity, "YYYY-MM-DD")
        return func.to_char(column, fmt)

    fmt = {
        "monthly": "%Y-%m",
        "weekly": "%Y-W%W",
        "daily": "%Y-%m-%d",
    }.get(granularity, "%Y-%m-%d")
    return func.strftime(fmt, column)


def get_analytics_overview(
    db: Session, *, trend_granularity: str = "daily"
) -> dict:
    """Compute real-time analytics strictly from actual database records."""
    total_users = db.scalar(select(func.count(User.id))) or 0
    active_users = (
        db.scalar(select(func.count(User.id)).where(User.is_active.is_(True)))
        or 0
    )
    inactive_users = total_users - active_users

    total_products = (
        db.scalar(
            select(func.count(Product.id)).where(Product.is_active.is_(True))
        )
        or 0
    )
    out_of_stock_products = (
        db.scalar(
            select(func.count(Product.id)).where(
                Product.is_active.is_(True), Product.stock == 0
            )
        )
        or 0
    )
    total_categories = (
        db.scalar(
            select(func.count(func.distinct(Product.category))).where(
                Product.is_active.is_(True)
            )
        )
        or 0
    )

    total_interactions = db.scalar(select(func.count(Interaction.id))) or 0

    # Order status breakdown & revenue separation
    order_status_rows = db.execute(
        select(Order.status, func.count(Order.id)).group_by(Order.status)
    ).all()
    order_counts = {str(st): int(cnt) for st, cnt in order_status_rows}
    total_orders = sum(order_counts.values())

    total_revenue_raw = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(
                Order.status != "cancelled"
            )
        )
        or 0
    )
    paid_revenue_raw = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(
                Order.status != "cancelled",
                Order.payment_status == "completed",
            )
        )
        or 0
    )
    pending_cod_raw = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(
                Order.status != "cancelled",
                Order.payment_method == "cod",
                Order.payment_status == "pending",
            )
        )
        or 0
    )
    cancelled_amount_raw = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0)).where(
                Order.status == "cancelled"
            )
        )
        or 0
    )

    total_revenue = round(float(total_revenue_raw), 2)
    paid_revenue = round(float(paid_revenue_raw), 2)
    pending_cod_amount = round(float(pending_cod_raw), 2)
    cancelled_order_amount = round(float(cancelled_amount_raw), 2)

    # Interaction type distribution
    dist_rows = db.execute(
        select(Interaction.interaction_type, func.count(Interaction.id))
        .group_by(Interaction.interaction_type)
        .order_by(func.count(Interaction.id).desc())
    ).all()
    interaction_distribution = [
        {"name": itype, "count": int(cnt)} for itype, cnt in dist_rows
    ]

    # Most viewed products
    most_viewed_rows = db.execute(
        select(
            Product.id,
            Product.name,
            Product.category,
            func.count(Interaction.id).label("cnt"),
        )
        .join(Interaction, Interaction.product_id == Product.id)
        .where(
            Product.is_active.is_(True),
            Interaction.interaction_type == "view",
        )
        .group_by(Product.id, Product.name, Product.category)
        .order_by(func.count(Interaction.id).desc())
        .limit(5)
    ).all()
    most_viewed_products = [
        {
            "product_id": pid,
            "name": name,
            "category": cat,
            "count": int(cnt),
            "average_rating": None,
        }
        for pid, name, cat, cnt in most_viewed_rows
    ]

    # Most purchased products (from purchase interactions)
    most_purchased_rows = db.execute(
        select(
            Product.id,
            Product.name,
            Product.category,
            func.count(Interaction.id).label("cnt"),
        )
        .join(Interaction, Interaction.product_id == Product.id)
        .where(
            Product.is_active.is_(True),
            Interaction.interaction_type == "purchase",
        )
        .group_by(Product.id, Product.name, Product.category)
        .order_by(func.count(Interaction.id).desc())
        .limit(5)
    ).all()
    most_purchased_products = [
        {
            "product_id": pid,
            "name": name,
            "category": cat,
            "count": int(cnt),
            "average_rating": None,
        }
        for pid, name, cat, cnt in most_purchased_rows
    ]

    # Best-selling products (from non-cancelled OrderItem quantities & revenue)
    best_selling_rows = db.execute(
        select(
            OrderItem.product_id,
            OrderItem.product_name_snapshot,
            func.coalesce(
                OrderItem.product_category_snapshot,
                Product.category,
                "General",
            ).label("category"),
            func.coalesce(func.sum(OrderItem.quantity), 0).label("units_sold"),
            func.coalesce(func.sum(OrderItem.line_total), 0).label("revenue"),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .outerjoin(Product, Product.id == OrderItem.product_id)
        .where(Order.status != "cancelled")
        .group_by(
            OrderItem.product_id,
            OrderItem.product_name_snapshot,
            OrderItem.product_category_snapshot,
            Product.category,
        )
        .order_by(
            func.sum(OrderItem.quantity).desc(),
            func.sum(OrderItem.line_total).desc(),
        )
        .limit(8)
    ).all()
    best_selling_products = [
        {
            "product_id": int(pid),
            "name": str(name),
            "category": str(cat),
            "units_sold": int(units),
            "revenue": round(float(rev), 2),
        }
        for pid, name, cat, units, rev in best_selling_rows
    ]

    # Highest-rated products (Reviews first, fallback to rating interactions)
    review_rated_rows = db.execute(
        select(
            Product.id,
            Product.name,
            Product.category,
            func.count(Review.id).label("cnt"),
            func.avg(Review.rating).label("avg_r"),
        )
        .join(Review, Review.product_id == Product.id)
        .where(Product.is_active.is_(True))
        .group_by(Product.id, Product.name, Product.category)
        .order_by(func.avg(Review.rating).desc(), func.count(Review.id).desc())
        .limit(5)
    ).all()

    if review_rated_rows:
        highest_rated_products = [
            {
                "product_id": pid,
                "name": name,
                "category": cat,
                "count": int(cnt),
                "average_rating": round(float(avg_r), 2),
            }
            for pid, name, cat, cnt, avg_r in review_rated_rows
        ]
    else:
        legacy_rated_rows = db.execute(
            select(
                Product.id,
                Product.name,
                Product.category,
                func.count(Interaction.id).label("cnt"),
                func.avg(Interaction.rating).label("avg_r"),
            )
            .join(Interaction, Interaction.product_id == Product.id)
            .where(
                Product.is_active.is_(True),
                Interaction.interaction_type == "rating",
                Interaction.rating.is_not(None),
            )
            .group_by(Product.id, Product.name, Product.category)
            .order_by(
                func.avg(Interaction.rating).desc(),
                func.count(Interaction.id).desc(),
            )
            .limit(5)
        ).all()
        highest_rated_products = [
            {
                "product_id": pid,
                "name": name,
                "category": cat,
                "count": int(cnt),
                "average_rating": round(float(avg_r), 2),
            }
            for pid, name, cat, cnt, avg_r in legacy_rated_rows
        ]

    # Popular categories (active product count + interaction count)
    cat_product_rows = db.execute(
        select(Product.category, func.count(Product.id))
        .where(Product.is_active.is_(True))
        .group_by(Product.category)
    ).all()
    cat_interaction_rows = db.execute(
        select(Product.category, func.count(Interaction.id))
        .join(Interaction, Interaction.product_id == Product.id)
        .where(Product.is_active.is_(True))
        .group_by(Product.category)
    ).all()
    cat_int_map = {cat: int(cnt) for cat, cnt in cat_interaction_rows}
    popular_categories = sorted(
        [
            {
                "category": cat,
                "product_count": int(p_cnt),
                "interaction_count": cat_int_map.get(cat, 0),
            }
            for cat, p_cnt in cat_product_rows
        ],
        key=lambda x: (x["interaction_count"], x["product_count"]),
        reverse=True,
    )

    # Category-wise sales (non-cancelled orders)
    category_sales_rows = db.execute(
        select(
            func.coalesce(
                OrderItem.product_category_snapshot,
                Product.category,
                "Uncategorized",
            ).label("category"),
            func.count(func.distinct(OrderItem.order_id)).label("order_count"),
            func.coalesce(func.sum(OrderItem.quantity), 0).label("units_sold"),
            func.coalesce(func.sum(OrderItem.line_total), 0).label("revenue"),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .outerjoin(Product, Product.id == OrderItem.product_id)
        .where(Order.status != "cancelled")
        .group_by(
            func.coalesce(
                OrderItem.product_category_snapshot,
                Product.category,
                "Uncategorized",
            )
        )
        .order_by(func.sum(OrderItem.line_total).desc())
    ).all()
    category_sales = [
        {
            "category": str(cat),
            "order_count": int(oc),
            "units_sold": int(units),
            "revenue": round(float(rev), 2),
        }
        for cat, oc, units, rev in category_sales_rows
    ]

    # Recent orders
    recent_order_rows = db.execute(
        select(
            Order.id,
            Order.order_number,
            func.coalesce(Order.recipient_name, User.full_name, "Customer").label(
                "customer_name"
            ),
            Order.total_amount,
            Order.status,
            Order.payment_method,
            Order.payment_status,
            Order.created_at,
        )
        .outerjoin(User, User.id == Order.user_id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(8)
    ).all()
    recent_orders = [
        {
            "id": int(oid),
            "order_number": order_no,
            "customer_name": str(cust_name),
            "total_amount": round(float(tot), 2),
            "status": str(st),
            "payment_method": str(pm),
            "payment_status": str(ps),
            "created_at": created_at,
        }
        for oid, order_no, cust_name, tot, st, pm, ps, created_at in recent_order_rows
    ]

    # Monthly sales trends (non-cancelled orders)
    sales_period_expr = _trend_period_expression(
        db, Order.created_at, "monthly"
    ).label("period")
    monthly_sales_rows = db.execute(
        select(
            sales_period_expr,
            func.count(Order.id).label("orders"),
            func.coalesce(func.sum(Order.total_amount), 0).label("revenue"),
        )
        .where(Order.created_at.is_not(None), Order.status != "cancelled")
        .group_by(sales_period_expr)
        .order_by(sales_period_expr.asc())
    ).all()
    monthly_sales_trends = [
        {
            "period": str(period),
            "orders": int(cnt),
            "revenue": round(float(rev), 2),
        }
        for period, cnt, rev in monthly_sales_rows
        if period is not None
    ]

    # Interaction trends grouped in SQL by daily / weekly / monthly
    period_expr = _trend_period_expression(
        db, Interaction.created_at, trend_granularity
    ).label("period")
    trend_rows = db.execute(
        select(period_expr, func.count(Interaction.id).label("cnt"))
        .where(Interaction.created_at.is_not(None))
        .group_by(period_expr)
        .order_by(period_expr.asc())
    ).all()
    interaction_trends = [
        {"period": str(period), "interactions": int(count)}
        for period, count in trend_rows
        if period is not None
    ]

    # Recommendation usage statistics
    rec_total_req = db.scalar(select(func.count(RecommendationLog.id))) or 0
    rec_total_items = (
        db.scalar(
            select(func.coalesce(func.sum(RecommendationLog.recommended_count), 0))
        )
        or 0
    )
    rec_strategy_rows = db.execute(
        select(
            RecommendationLog.strategy, func.count(RecommendationLog.id)
        )
        .group_by(RecommendationLog.strategy)
        .order_by(func.count(RecommendationLog.id).desc())
    ).all()
    recommendation_usage = {
        "total_requests": int(rec_total_req),
        "total_items_recommended": int(rec_total_items),
        "by_strategy": [
            {"name": strat, "count": int(cnt)}
            for strat, cnt in rec_strategy_rows
        ],
    }

    return {
        "total_users": int(total_users),
        "active_users": int(active_users),
        "inactive_users": int(inactive_users),
        "total_products": int(total_products),
        "out_of_stock_products": int(out_of_stock_products),
        "total_categories": int(total_categories),
        "total_interactions": int(total_interactions),
        "total_orders": int(total_orders),
        "pending_orders": order_counts.get("pending", 0),
        "confirmed_orders": order_counts.get("confirmed", 0),
        "processing_orders": order_counts.get("processing", 0),
        "shipped_orders": order_counts.get("shipped", 0),
        "delivered_orders": order_counts.get("delivered", 0),
        "cancelled_orders": order_counts.get("cancelled", 0),
        "total_revenue": total_revenue,
        "paid_revenue": paid_revenue,
        "pending_cod_amount": pending_cod_amount,
        "cancelled_order_amount": cancelled_order_amount,
        "interaction_distribution": interaction_distribution,
        "most_viewed_products": most_viewed_products,
        "most_purchased_products": most_purchased_products,
        "highest_rated_products": highest_rated_products,
        "best_selling_products": best_selling_products,
        "popular_categories": popular_categories,
        "category_sales": category_sales,
        "recent_orders": recent_orders,
        "monthly_sales_trends": monthly_sales_trends,
        "interaction_trends": interaction_trends,
        "trend_granularity": trend_granularity,
        "recommendation_usage": recommendation_usage,
    }
