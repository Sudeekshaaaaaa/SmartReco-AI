"""Centralized API router factory supporting /api/v1 and legacy /api mounts."""

from fastapi import APIRouter

from backend.api.routes import (
    analytics,
    auth,
    cart,
    decisions,
    health,
    interactions,
    orders,
    payments,
    products,
    recently_viewed,
    recommendations,
    reviews,
    users,
    wishlist,
)


def build_api_router() -> APIRouter:
    """Assemble all domain routers under a single mountable APIRouter."""
    api_router = APIRouter()
    api_router.include_router(health.router)
    api_router.include_router(auth.router)
    api_router.include_router(products.router)
    api_router.include_router(users.router)
    api_router.include_router(analytics.router)
    api_router.include_router(interactions.router)
    api_router.include_router(recently_viewed.router)
    api_router.include_router(recommendations.router)
    api_router.include_router(decisions.router)
    api_router.include_router(wishlist.router)
    api_router.include_router(cart.router)
    api_router.include_router(orders.router)
    api_router.include_router(payments.router)
    api_router.include_router(reviews.router)
    return api_router
