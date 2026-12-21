"""Shopping cart business logic with stock validation and subtotal calculations."""

from decimal import Decimal

from sqlalchemy.orm import Session

from backend.models.user import User
from backend.repositories import cart_repo, product_repo
from backend.schemas.cart import CartItemResponse, CartSummaryResponse
from backend.services.interaction_service import record_system_interaction
from backend.services.pricing_service import (
    FREE_SHIPPING_THRESHOLD,
    compute_mrp_from_price,
    compute_shipping_charge,
    quantize_money,
)
from backend.services.product_service import _enrich_products


def get_cart_summary(db: Session, *, current_user: User) -> CartSummaryResponse:
    """Return user cart items, clean up inactive items, and flag stock warnings."""
    cart_items = cart_repo.list_user_cart(db, user_id=current_user.id)
    active_items = []
    inactive_items = []
    for item in cart_items:
        if item.product and item.product.is_active:
            active_items.append(item)
        else:
            inactive_items.append(item)

    warnings: list[str] = []
    removed_inactive_count = len(inactive_items)
    if inactive_items:
        for stale in inactive_items:
            db.delete(stale)
        db.commit()
        warnings.append(
            f"Removed {removed_inactive_count} unavailable product(s) from your cart."
        )

    if not active_items:
        return CartSummaryResponse(
            items=[],
            total_items=0,
            subtotal=Decimal("0.00"),
            mrp_subtotal=Decimal("0.00"),
            discount_savings=Decimal("0.00"),
            shipping_charge=Decimal("0.00"),
            free_shipping_threshold=FREE_SHIPPING_THRESHOLD,
            total=Decimal("0.00"),
            removed_inactive_count=removed_inactive_count,
            has_stock_warnings=False,
            warnings=warnings,
        )

    enriched = _enrich_products(db, [item.product for item in active_items])
    product_map = {prod.id: prod for prod in enriched}

    responses: list[CartItemResponse] = []
    subtotal = Decimal("0.00")
    mrp_subtotal = Decimal("0.00")
    total_qty = 0
    has_stock_warnings = False

    for item in active_items:
        available_stock = int(item.product.stock)
        stock_warning: str | None = None
        if available_stock <= 0:
            stock_warning = f"{item.product.name} is currently out of stock."
        elif item.quantity > available_stock:
            stock_warning = (
                f"Only {available_stock} unit(s) available in stock for "
                f"{item.product.name} (you have {item.quantity} in cart)."
            )

        if stock_warning is not None:
            has_stock_warnings = True
            warnings.append(stock_warning)

        unit_price = quantize_money(item.product.price)
        discount_pct = int(item.product.discount_percentage or 0)
        mrp_price = compute_mrp_from_price(unit_price, discount_pct)
        line_total = quantize_money(unit_price * item.quantity)
        line_mrp = quantize_money((mrp_price or unit_price) * item.quantity)
        subtotal += line_total
        mrp_subtotal += line_mrp
        total_qty += item.quantity
        responses.append(
            CartItemResponse(
                id=item.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=unit_price,
                mrp_price=mrp_price,
                line_total=line_total,
                available_stock=available_stock,
                stock_warning=stock_warning,
                created_at=item.created_at,
                updated_at=item.updated_at,
                product=product_map[item.product_id],
            )
        )

    subtotal = quantize_money(subtotal)
    mrp_subtotal = quantize_money(mrp_subtotal)
    discount_savings = quantize_money(max(Decimal("0.00"), mrp_subtotal - subtotal))
    shipping_charge = compute_shipping_charge(subtotal)
    total = quantize_money(subtotal + shipping_charge)
    return CartSummaryResponse(
        items=responses,
        total_items=total_qty,
        subtotal=subtotal,
        mrp_subtotal=mrp_subtotal,
        discount_savings=discount_savings,
        shipping_charge=shipping_charge,
        free_shipping_threshold=FREE_SHIPPING_THRESHOLD,
        total=total,
        removed_inactive_count=removed_inactive_count,
        has_stock_warnings=has_stock_warnings,
        warnings=warnings,
    )


def add_to_cart(
    db: Session,
    *,
    current_user: User,
    product_id: int,
    quantity: int,
) -> CartSummaryResponse:
    """Add product quantity to cart after validating active status and available stock."""
    product = product_repo.get_product_by_id(db, product_id)
    if product is None:
        raise LookupError("Product not found")

    if product.stock <= 0:
        raise ValueError("This product is currently out of stock.")

    existing = cart_repo.find_cart_item(
        db, user_id=current_user.id, product_id=product_id
    )
    next_qty = (existing.quantity if existing else 0) + quantity

    if next_qty > product.stock:
        raise ValueError(
            f"Only {product.stock} unit(s) available in stock for {product.name}."
        )

    if existing is not None:
        existing.quantity = next_qty
        cart_repo.save_cart_item(db, existing)
    else:
        cart_repo.create_cart_item(
            db,
            user_id=current_user.id,
            product_id=product_id,
            quantity=quantity,
        )
        record_system_interaction(
            db,
            user_id=current_user.id,
            product_id=product_id,
            interaction_type="cart",
        )

    return get_cart_summary(db, current_user=current_user)


def update_cart_quantity(
    db: Session,
    *,
    current_user: User,
    product_id: int,
    quantity: int,
) -> CartSummaryResponse:
    """Set a cart item's exact quantity after checking available stock."""
    item = cart_repo.find_cart_item(
        db, user_id=current_user.id, product_id=product_id
    )
    if item is None:
        raise LookupError("Cart item not found")

    product = product_repo.get_product_by_id(db, product_id)
    if product is None:
        raise LookupError("Product is no longer available")

    if product.stock <= 0:
        raise ValueError(f"{product.name} is currently out of stock.")

    if quantity > product.stock:
        raise ValueError(
            f"Only {product.stock} unit(s) available in stock for {product.name}."
        )

    item.quantity = quantity
    cart_repo.save_cart_item(db, item)
    return get_cart_summary(db, current_user=current_user)


def remove_from_cart(
    db: Session, *, current_user: User, product_id: int
) -> CartSummaryResponse:
    """Remove a single product from the user's cart."""
    item = cart_repo.find_cart_item(
        db, user_id=current_user.id, product_id=product_id
    )
    if item is None:
        raise LookupError("Cart item not found")
    cart_repo.delete_cart_item(db, item)
    return get_cart_summary(db, current_user=current_user)


def clear_cart(db: Session, *, current_user: User) -> CartSummaryResponse:
    """Clear all items from the user's shopping cart."""
    cart_repo.clear_user_cart(db, user_id=current_user.id)
    return get_cart_summary(db, current_user=current_user)
