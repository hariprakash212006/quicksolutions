export type DealStatus = 'active' | 'upcoming' | 'expired' | 'inactive' | 'invalid';

export interface DealWindowInput {
  active?: boolean;
  startTime?: Date | string | null;
  endTime?: Date | string | null;
}

export interface DealWindowEvaluation {
  status: DealStatus;
  isActive: boolean;
  startMs: number | null;
  endMs: number | null;
  remainingMs: number;
}

export interface DealOfTheDayConfig extends DealWindowInput {
  badge?: string;
  title?: string;
  subtitle?: string;
  productId?: any;
  productSlug?: string;
  originalPrice?: number;
  dealPrice?: number;
  discountPercentage?: number;
  image?: string;
  ctaText?: string;
  ctaLink?: string;
}

export interface ActiveDealProductInfo {
  active: boolean;
  badge: string;
  startTime?: string;
  endTime: string;
  dealPrice: number;
  originalPrice: number;
  discountPercentage: number;
}

/**
 * Parses a Date or ISO/timestamp string into epoch milliseconds.
 * Returns null when empty/undefined, or NaN when non-empty and invalid.
 */
export const parseTimestampMs = (value?: Date | string | number | null): number | null => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : NaN;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : NaN;
};

/**
 * Evaluates a deal window against authoritative epoch time `nowMs`.
 * Rule: active ONLY when `active !== false`, valid `endTime`,
 * `(startTime === null || nowMs >= startMs)`, and `nowMs < endMs`.
 */
export const evaluateDealWindow = (
  deal?: DealWindowInput | null,
  nowMs: number = Date.now()
): DealWindowEvaluation => {
  if (!deal || deal.active === false) {
    return { status: 'inactive', isActive: false, startMs: null, endMs: null, remainingMs: 0 };
  }

  const startMs = parseTimestampMs(deal.startTime);
  const endMs = parseTimestampMs(deal.endTime);

  if (startMs !== null && Number.isNaN(startMs)) {
    return { status: 'invalid', isActive: false, startMs: null, endMs: null, remainingMs: 0 };
  }

  if (endMs === null || Number.isNaN(endMs)) {
    return { status: 'invalid', isActive: false, startMs, endMs: null, remainingMs: 0 };
  }

  if (startMs !== null && endMs <= startMs) {
    return { status: 'invalid', isActive: false, startMs, endMs, remainingMs: 0 };
  }

  if (startMs !== null && nowMs < startMs) {
    return {
      status: 'upcoming',
      isActive: false,
      startMs,
      endMs,
      remainingMs: 0,
    };
  }

  if (nowMs >= endMs) {
    return {
      status: 'expired',
      isActive: false,
      startMs,
      endMs,
      remainingMs: 0,
    };
  }

  return {
    status: 'active',
    isActive: true,
    startMs,
    endMs,
    remainingMs: endMs - nowMs,
  };
};

/**
 * Computes integer discount percentage rounded consistently from original & deal prices.
 */
export const computeDiscountPercentage = (originalPrice: number, dealPrice: number): number => {
  if (!Number.isFinite(originalPrice) || !Number.isFinite(dealPrice) || originalPrice <= 0 || dealPrice >= originalPrice) {
    return 0;
  }
  const pct = Math.round(((originalPrice - dealPrice) / originalPrice) * 100);
  return Math.max(0, Math.min(100, pct));
};

/**
 * Computes deal price from original price and discount percentage without floating-point drift.
 */
export const computeDealPriceFromDiscount = (originalPrice: number, discountPercentage: number): number => {
  if (!Number.isFinite(originalPrice) || originalPrice <= 0) return 0;
  const clampedPct = Math.max(0, Math.min(100, Number.isFinite(discountPercentage) ? discountPercentage : 0));
  // Multiply in integer paise/basis points first to avoid binary floating-point rounding drift
  const discountAmount = Math.round((originalPrice * clampedPct) / 100);
  return Math.max(0, originalPrice - discountAmount);
};

/**
 * Validates deal pricing and schedule fields submitted by admin.
 * Returns an error message string if invalid, or null if valid.
 */
export const validateDealConfigPayload = (
  label: string,
  payload?: DealWindowInput & { originalPrice?: number; dealPrice?: number; discountPercentage?: number }
): string | null => {
  if (!payload) return null;

  const startMs = parseTimestampMs(payload.startTime);
  const endMs = parseTimestampMs(payload.endTime);

  if (payload.startTime !== undefined && payload.startTime !== null && payload.startTime !== '' && Number.isNaN(startMs)) {
    return `${label}: Invalid start date/time.`;
  }
  if (payload.endTime !== undefined && payload.endTime !== null && payload.endTime !== '' && Number.isNaN(endMs)) {
    return `${label}: Invalid end date/time.`;
  }
  if (payload.active !== false && endMs === null) {
    return `${label}: End date & time is required when the campaign is active.`;
  }
  if (startMs !== null && endMs !== null && endMs <= startMs) {
    return `${label}: End date & time must be strictly after start date & time.`;
  }

  if (payload.originalPrice !== undefined) {
    if (!Number.isFinite(payload.originalPrice) || payload.originalPrice < 0) {
      return `${label}: Original price must be a valid non-negative number.`;
    }
  }
  if (payload.dealPrice !== undefined) {
    if (!Number.isFinite(payload.dealPrice) || payload.dealPrice < 0) {
      return `${label}: Deal price must be a valid non-negative number.`;
    }
    if (payload.originalPrice !== undefined && payload.dealPrice > payload.originalPrice) {
      return `${label}: Deal price cannot exceed original price.`;
    }
  }
  if (payload.discountPercentage !== undefined) {
    if (!Number.isFinite(payload.discountPercentage) || payload.discountPercentage < 0 || payload.discountPercentage > 100) {
      return `${label}: Discount percentage must be between 0 and 100.`;
    }
  }

  return null;
};

/**
 * Resolves a product's effective pricing and active deal metadata against Deal of the Day.
 */
export const applyActiveDealToProduct = <T extends Record<string, any>>(
  rawProduct: T,
  dealOfTheDay?: DealOfTheDayConfig | null,
  nowMs: number = Date.now()
): T & { regularSellingPrice?: number; dealInfo?: ActiveDealProductInfo } => {
  const productObj: any = typeof rawProduct.toJSON === 'function' ? rawProduct.toJSON() : { ...rawProduct };

  const regularPrice = Number(productObj.sellingPrice || 0);
  const regularMrp = Number(productObj.mrp || regularPrice);
  const regularDiscount = computeDiscountPercentage(regularMrp, regularPrice);

  if (!dealOfTheDay || !dealOfTheDay.productId) {
    return {
      ...productObj,
      discount: regularDiscount,
      dealInfo: undefined,
    };
  }

  const matchesProduct = String(dealOfTheDay.productId) === String(productObj._id);
  if (!matchesProduct) {
    return {
      ...productObj,
      discount: regularDiscount,
      dealInfo: undefined,
    };
  }

  const evalResult = evaluateDealWindow(dealOfTheDay, nowMs);
  const dealPrice = Number(dealOfTheDay.dealPrice);
  const validDealPrice = Number.isFinite(dealPrice) && dealPrice > 0;

  if (!evalResult.isActive || !validDealPrice || evalResult.endMs === null) {
    return {
      ...productObj,
      sellingPrice: regularPrice,
      mrp: regularMrp,
      discount: regularDiscount,
      regularSellingPrice: regularPrice,
      dealInfo: undefined,
    };
  }

  const effectiveMrp = Math.max(
    regularMrp,
    Number.isFinite(Number(dealOfTheDay.originalPrice)) ? Number(dealOfTheDay.originalPrice) : 0,
    dealPrice
  );
  const effectiveDiscount = computeDiscountPercentage(effectiveMrp, dealPrice);

  return {
    ...productObj,
    regularSellingPrice: regularPrice,
    mrp: effectiveMrp,
    sellingPrice: dealPrice,
    discount: effectiveDiscount,
    dealInfo: {
      active: true,
      badge: dealOfTheDay.badge || 'Deal of the Day',
      startTime: evalResult.startMs !== null ? new Date(evalResult.startMs).toISOString() : undefined,
      endTime: new Date(evalResult.endMs).toISOString(),
      dealPrice,
      originalPrice: effectiveMrp,
      discountPercentage: effectiveDiscount,
    },
  };
};
