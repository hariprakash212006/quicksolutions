import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import type { CartItem, Product, ShippingConfig } from '../types';
import { DEALS_UPDATED_EVENT, syncServerTime } from '../utils/dealUtils';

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
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('qs_cart');
    return saved ? JSON.parse(saved) : [];
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponDiscount, setCouponDiscount] = useState<number>(0);
  const [shippingConfig, setShippingConfig] = useState<ShippingConfig>({
    allProductsFreeShipping: false,
    freeShippingThreshold: 2000,
    defaultShippingFee: 99,
    enabled: true,
  });

  const cartRef = useRef<CartItem[]>(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  const refreshShippingConfig = useCallback(async () => {
    try {
      const res = await axios.get('/api/cms', { params: { _t: Date.now() } });
      if (res.data?.serverTime) syncServerTime(res.data.serverTime);
      if (res.data?.success && res.data?.cms?.shippingConfig) {
        setShippingConfig(res.data.cms.shippingConfig);
      }
    } catch {
      // Fallback to default config
    }
  }, []);

  const syncCartWithServer = useCallback(async () => {
    const currentCart = cartRef.current;
    if (currentCart.length === 0) return;
    try {
      const productIds = currentCart.map((i) => i.product._id).filter(Boolean);
      if (productIds.length === 0) return;
      const res = await axios.post('/api/products/validate-cart', { productIds });
      if (res.data?.serverTime) syncServerTime(res.data.serverTime);
      if (res.data?.shippingConfig) setShippingConfig(res.data.shippingConfig);
      if (!res.data?.success || !Array.isArray(res.data.products)) return;

      const freshMap = new Map<string, Product>(
        res.data.products.map((p: Product) => [String(p._id), p])
      );

      setCart((prev) => {
        let changed = false;
        const next: CartItem[] = [];
        for (const item of prev) {
          const fresh = freshMap.get(String(item.product._id));
          if (!fresh || fresh.stock <= 0) {
            changed = true;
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
          }
          next.push({ product: fresh, quantity: nextQty });
        }
        return changed ? next : prev;
      });
    } catch {
      // Silent fallback if offline; backend still validates at checkout
    }
  }, []);

  useEffect(() => {
    refreshShippingConfig();
    syncCartWithServer();
  }, [refreshShippingConfig, syncCartWithServer]);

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
