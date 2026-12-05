import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import type { CartItem, Product, ShippingConfig } from '../types';
import { DEALS_UPDATED_EVENT, syncServerTime } from '../utils/dealUtils';
import { useCMSQuery } from '../hooks/useStoreQueries';
import { isTransientApiError } from '../config/api';

interface CartContextType {
  cart: CartItem[];
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  subtotal: number;
  tax: number;
  shipping: number;
  total: number;
  itemCount: number;
  appliedCoupon: string | null;
  couponDiscount: number;
  applyCoupon: (code: string, discountAmount: number) => void;
  removeCoupon: () => void;
  shippingConfig: ShippingConfig;
  refreshShippingConfig: () => Promise<void>;
  syncCartWithServer: () => Promise<void>;
  cartSyncNotice: string | null;
  clearCartSyncNotice: () => void;
}

const DEFAULT_SHIPPING_CONFIG: ShippingConfig = {
  allProductsFreeShipping: false,
  freeShippingThreshold: 2000,
  defaultShippingFee: 99,
  enabled: true,
};

function readInitialCart(): CartItem[] {
  try {
    const saved = localStorage.getItem('qs_cart');
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        Boolean(item && item.product && typeof item.product._id === 'string' && Number(item.quantity) > 0)
    );
  } catch {
    return [];
  }
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cart, setCart] = useState<CartItem[]>(readInitialCart);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponDiscount, setCouponDiscount] = useState<number>(0);
  const [shippingConfigOverride, setShippingConfigOverride] = useState<ShippingConfig | null>(null);
  const [cartSyncNotice, setCartSyncNotice] = useState<string | null>(null);

  const cmsQuery = useCMSQuery();
  const shippingConfig =
    shippingConfigOverride ?? cmsQuery.data?.shippingConfig ?? DEFAULT_SHIPPING_CONFIG;

  const cartRef = useRef<CartItem[]>(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  const clearCartSyncNotice = useCallback(() => setCartSyncNotice(null), []);

  const refreshShippingConfig = useCallback(async () => {
    try {
      const res = await cmsQuery.refetch();
      if (res.data?.shippingConfig) {
        setShippingConfigOverride(res.data.shippingConfig);
      }
    } catch {
      // Fallback to cached/default config
    }
  }, [cmsQuery]);

  const syncCartWithServer = useCallback(async () => {
    const currentCart = cartRef.current;
    if (currentCart.length === 0) return;

    const productIds = currentCart.map((i) => i.product._id).filter(Boolean);
    if (productIds.length === 0) return;

    const maxAttempts = 2;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await axios.post('/api/products/validate-cart', { productIds });
        if (res.data?.serverTime) syncServerTime(res.data.serverTime);
        if (res.data?.shippingConfig) setShippingConfigOverride(res.data.shippingConfig);
        if (!res.data?.success || !Array.isArray(res.data.products)) return;

        const freshMap = new Map<string, Product>(
          res.data.products.map((p: Product) => [String(p._id), p])
        );

        let removedCount = 0;
        let updatedCount = 0;

        setCart((prev) => {
          let changed = false;
          const next: CartItem[] = [];
          for (const item of prev) {
            const fresh = freshMap.get(String(item.product._id));
            if (!fresh || fresh.stock <= 0) {
              changed = true;
              removedCount++;
              continue;
            }
            const nextQty = Math.min(fresh.stock, item.quantity);
            if (
              nextQty !== item.quantity ||
              fresh.sellingPrice !== item.product.sellingPrice ||
              fresh.mrp !== item.product.mrp ||
              fresh.discount !== item.product.discount ||
              fresh.stock !== item.product.stock ||
              fresh.isCODEnabled !== item.product.isCODEnabled ||
              fresh.deliveryCharge !== item.product.deliveryCharge ||
              Boolean(fresh.dealInfo?.active) !== Boolean(item.product.dealInfo?.active)
            ) {
              changed = true;
              updatedCount++;
            }
            next.push({ product: fresh, quantity: nextQty });
          }
          return changed ? next : prev;
        });

        if (removedCount > 0) {
          setCartSyncNotice(
            `${removedCount} unavailable or out-of-stock item${removedCount > 1 ? 's were' : ' was'} removed from your cart.`
          );
        } else if (updatedCount > 0) {
          setCartSyncNotice('Your cart prices and stock were updated to match the latest store catalog.');
        }
        return;
      } catch (err) {
        if (!isTransientApiError(err) || attempt === maxAttempts - 1) {
          // Silent fallback if offline; backend still validates atomically at checkout
          return;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }, []);

  useEffect(() => {
    syncCartWithServer();
  }, [syncCartWithServer]);

  useEffect(() => {
    if (isCartOpen) {
      syncCartWithServer();
    }
  }, [isCartOpen, syncCartWithServer]);

  useEffect(() => {
    const handleDealsUpdate = () => syncCartWithServer();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncCartWithServer();
      }
    };
    window.addEventListener(DEALS_UPDATED_EVENT, handleDealsUpdate);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener(DEALS_UPDATED_EVENT, handleDealsUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncCartWithServer]);

  useEffect(() => {
    localStorage.setItem('qs_cart', JSON.stringify(cart));
  }, [cart]);

  const addToCart = (product: Product, quantity = 1) => {
    setCart((prev) => {
      const existingIndex = prev.findIndex((item) => item.product._id === product._id);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex].quantity = Math.min(product.stock, updated[existingIndex].quantity + quantity);
        return updated;
      }
      return [...prev, { product, quantity: Math.min(product.stock, quantity) }];
    });
    setIsCartOpen(true);
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product._id !== productId));
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.product._id === productId
          ? { ...item, quantity: Math.min(item.product.stock, quantity) }
          : item
      )
    );
  };

  const clearCart = () => {
    setCart([]);
    setAppliedCoupon(null);
    setCouponDiscount(0);
  };

  const applyCoupon = (code: string, discountAmount: number) => {
    setAppliedCoupon(code);
    setCouponDiscount(discountAmount);
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponDiscount(0);
  };

  const subtotal = cart.reduce((sum, item) => sum + item.product.sellingPrice * item.quantity, 0);
  const tax = Math.round(subtotal * 0.18);

  let shipping = 0;
  if (subtotal > 0) {
    if (shippingConfig.allProductsFreeShipping) {
      shipping = 0;
    } else if (!shippingConfig.enabled) {
      shipping = shippingConfig.defaultShippingFee ?? 99;
    } else if (subtotal >= (shippingConfig.freeShippingThreshold ?? 2000)) {
      shipping = 0;
    } else {
      const itemCharges = cart.reduce(
        (sum, item) => sum + (item.product.deliveryCharge || 0) * item.quantity,
        0
      );
      shipping = itemCharges > 0 ? itemCharges : (shippingConfig.defaultShippingFee ?? 99);
    }
  }

  const total = Math.max(0, subtotal + shipping - couponDiscount);
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        isCartOpen,
        setIsCartOpen,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        subtotal,
        tax,
        shipping,
        total,
        itemCount,
        appliedCoupon,
        couponDiscount,
        applyCoupon,
        removeCoupon,
        shippingConfig,
        refreshShippingConfig,
        syncCartWithServer,
        cartSyncNotice,
        clearCartSyncNotice,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within a CartProvider');
  return context;
};
