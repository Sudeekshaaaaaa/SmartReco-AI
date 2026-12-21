"""ORM model registry."""

from backend.models.cart import CartItem
from backend.models.decision_report import DecisionReport
from backend.models.interaction import Interaction
from backend.models.order import Order, OrderItem, OrderStatusHistory
from backend.models.payment import Payment
from backend.models.product import Product
from backend.models.recently_viewed import RecentlyViewedProduct
from backend.models.recommendation_log import RecommendationLog
from backend.models.review import Review
from backend.models.user import User
from backend.models.wishlist import WishlistItem

__all__ = [
    "User",
    "Product",
    "Interaction",
    "WishlistItem",
    "CartItem",
    "Order",
    "OrderItem",
    "OrderStatusHistory",
    "Payment",
    "RecentlyViewedProduct",
    "Review",
    "RecommendationLog",
    "DecisionReport",
]
