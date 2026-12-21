"""Shared server-side pricing and shipping calculation helpers."""

from decimal import Decimal, ROUND_HALF_UP

FREE_SHIPPING_THRESHOLD = Decimal("999.00")
STANDARD_SHIPPING_CHARGE = Decimal("79.00")


def quantize_money(amount: Decimal | float | int | str) -> Decimal:
    """Round monetary amounts consistently to two decimal places."""
    return Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def compute_mrp_from_price(
    selling_price: Decimal, discount_percentage: int
) -> Decimal | None:
    """Derive implied MRP from selling price and discount percentage (0-90)."""
    if discount_percentage <= 0 or discount_percentage >= 100:
        return None
    factor = Decimal("1") - (Decimal(discount_percentage) / Decimal("100"))
    if factor <= 0:
        return None
    return (selling_price / factor).quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(
        Decimal("0.01")
    )


def compute_shipping_charge(subtotal: Decimal) -> Decimal:
    """Compute backend-authoritative shipping charge from order/cart subtotal."""
    if subtotal <= Decimal("0.00"):
        return Decimal("0.00")
    if subtotal >= FREE_SHIPPING_THRESHOLD:
        return Decimal("0.00")
    return STANDARD_SHIPPING_CHARGE
