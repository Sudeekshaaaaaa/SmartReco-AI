/**
 * Compute implied original MRP from selling price and discount percentage.
 */
export function getOriginalPrice(
  price: string | number,
  discountPercentage?: number
): number | null {
  const discount = discountPercentage ?? 0;
  if (discount <= 0 || discount >= 100) return null;
  const numeric = Number(price);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.round(numeric / (1 - discount / 100));
}
