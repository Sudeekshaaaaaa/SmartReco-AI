import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addToCart,
  getCart,
  removeFromCart,
  updateCartQuantity,
} from "../services/cartService";
import { placeOrder, reorderOrder } from "../services/orderService";
import {
  addToWishlist,
  getWishlist,
  removeFromWishlist,
} from "../services/wishlistService";
import type {
  CartSummary,
  CheckoutPayload,
  Product,
  WishlistItem,
} from "../types";

export function useCommerce(
  enabled: boolean,
  onToast: (message: string) => void,
  onOrderCompleted?: () => Promise<void>
) {
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [wishlistError, setWishlistError] = useState("");
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartError, setCartError] = useState("");

  const wishlistIds = useMemo(
    () => new Set(wishlistItems.map((item) => item.product_id)),
    [wishlistItems]
  );

  const refreshCustomerCommerce = useCallback(async () => {
    if (!enabled) return;

    setWishlistLoading(true);
    setCartLoading(true);
    setWishlistError("");
    setCartError("");

    try {
      const [wishRes, cartRes] = await Promise.all([getWishlist(), getCart()]);
      setWishlistItems(wishRes);
      setCart(cartRes);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Unable to load shopping data.";
      setWishlistError(msg);
      setCartError(msg);
    } finally {
      setWishlistLoading(false);
      setCartLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const run = async () => {
      setWishlistLoading(true);
      setCartLoading(true);
      setWishlistError("");
      setCartError("");
      try {
        const [wishRes, cartRes] = await Promise.all([getWishlist(), getCart()]);
        if (cancelled) return;
        setWishlistItems(wishRes);
        setCart(cartRes);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error ? err.message : "Unable to load shopping data.";
        setWishlistError(msg);
        setCartError(msg);
      } finally {
        if (!cancelled) {
          setWishlistLoading(false);
          setCartLoading(false);
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const handleToggleWishlist = async (product: Product) => {
    try {
      if (wishlistIds.has(product.id)) {
        await removeFromWishlist(product.id);
        setWishlistItems((prev) =>
          prev.filter((item) => item.product_id !== product.id)
        );
        onToast(`Removed "${product.name}" from wishlist.`);
      } else {
        const added = await addToWishlist(product.id);
        setWishlistItems((prev) => [added, ...prev]);
        onToast(`Saved "${product.name}" to wishlist.`);
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Unable to update wishlist."
      );
    }
  };

  const handleRemoveWishlist = async (productId: number) => {
    try {
      await removeFromWishlist(productId);
      setWishlistItems((prev) =>
        prev.filter((item) => item.product_id !== productId)
      );
      onToast("Removed from wishlist.");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Unable to remove wishlist item."
      );
    }
  };

  const handleAddToCart = async (product: Product, quantity: number = 1) => {
    try {
      const updated = await addToCart(product.id, quantity);
      setCart(updated);
      onToast(`Added "${product.name}" to cart.`);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Unable to add item to cart."
      );
    }
  };

  const handleUpdateCartQuantity = async (
    productId: number,
    quantity: number
  ) => {
    try {
      const updated = await updateCartQuantity(productId, quantity);
      setCart(updated);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Unable to update quantity."
      );
    }
  };

  const handleRemoveCartItem = async (productId: number) => {
    try {
      const updated = await removeFromCart(productId);
      setCart(updated);
      onToast("Removed item from cart.");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Unable to remove item.");
    }
  };

  const handleCheckout = async (
    payloadOrAddress: CheckoutPayload | string,
    notes?: string
  ) => {
    const order = await placeOrder(payloadOrAddress, notes);
    await Promise.all([
      refreshCustomerCommerce(),
      onOrderCompleted ? onOrderCompleted() : Promise.resolve(),
    ]);
    onToast(
      `Order ${order.order_number || `#${order.id}`} placed successfully.`
    );
    return order;
  };

  const handleReorder = async (orderId: number) => {
    const result = await reorderOrder(orderId);
    setCart(result.cart);
    if (result.added_count > 0) {
      onToast(
        `Added ${result.added_count} item(s) from order back to your cart.`
      );
    } else {
      onToast("No items from that order could be added to cart.");
    }
    return result;
  };

  const resetCommerce = () => {
    setWishlistItems([]);
    setCart(null);
    setWishlistError("");
    setCartError("");
  };

  return {
    wishlistItems,
    wishlistLoading,
    wishlistError,
    wishlistIds,
    cart,
    cartLoading,
    cartError,
    handleToggleWishlist,
    handleRemoveWishlist,
    handleAddToCart,
    handleUpdateCartQuantity,
    handleRemoveCartItem,
    handleCheckout,
    handleReorder,
    refreshCustomerCommerce,
    resetCommerce,
  };
}
