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

export interface CountdownBreakdown {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata is permanently UTC+05:30 (no DST)

// Monotonic server-time anchor so client device clock changes cannot extend deals
let anchorServerMs: number | null = null;
let anchorPerfMs: number | null = null;

export const syncServerTime = (serverTimeMs?: number | string | null): void => {
  if (serverTimeMs === undefined || serverTimeMs === null) return;
  const parsed = typeof serverTimeMs === 'number' ? serverTimeMs : Date.parse(String(serverTimeMs));
  if (!Number.isFinite(parsed)) return;
  anchorServerMs = parsed;
  anchorPerfMs = typeof performance !== 'undefined' ? performance.now() : null;
};

export const getAuthoritativeNowMs = (): number => {
  if (anchorServerMs !== null && anchorPerfMs !== null && typeof performance !== 'undefined') {
    const elapsed = Math.max(0, performance.now() - anchorPerfMs);
    return anchorServerMs + elapsed;
  }
  return Date.now();
};

export const parseTimestampMs = (value?: Date | string | number | null): number | null => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : NaN;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : NaN;
};

export const evaluateDealWindow = (
  deal?: DealWindowInput | null,
  nowMs: number = getAuthoritativeNowMs()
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

export const calculateCountdown = (
  targetEndMs?: number | null,
  nowMs: number = getAuthoritativeNowMs()
): CountdownBreakdown => {
  if (
    targetEndMs === undefined ||
    targetEndMs === null ||
    !Number.isFinite(targetEndMs) ||
    !Number.isFinite(nowMs) ||
    nowMs >= targetEndMs
  ) {
    return { totalMs: 0, days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }

  const diff = Math.max(0, targetEndMs - nowMs);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1000);

  return {
    totalMs: diff,
    days,
    hours,
    minutes,
    seconds,
    expired: diff <= 0,
  };
};

/**
 * Formats any timestamp into a `YYYY-MM-DDTHH:mm` string in Asia/Kolkata (IST)
 * suitable for `<input type="datetime-local" />`.
 */
export const formatTimestampToISTInput = (value?: Date | string | number | null): string => {
  const ms = parseTimestampMs(value);
  if (ms === null || Number.isNaN(ms)) return '';
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 16);
};

/**
 * Parses an `<input type="datetime-local" />` string (`YYYY-MM-DDTHH:mm`) as IST (+05:30)
 * and returns an unambiguous UTC ISO string.
 */
export const parseISTInputToISO = (value?: string | null): string | undefined => {
  if (!value || !value.trim()) return undefined;
  const trimmed = value.trim();
  // Already contains explicit timezone offset or Z
  if (/([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
  }
  const normalized = trimmed.length === 16 ? `${trimmed}:00+05:30` : `${trimmed}+05:30`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
};

export const formatISTReadable = (value?: Date | string | number | null): string => {
  const ms = parseTimestampMs(value);
  if (ms === null || Number.isNaN(ms)) return 'Not set';
  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms))} IST`;
};

export const computeDiscountPercentage = (originalPrice: number, dealPrice: number): number => {
  if (!Number.isFinite(originalPrice) || !Number.isFinite(dealPrice) || originalPrice <= 0 || dealPrice >= originalPrice) {
    return 0;
  }
  const pct = Math.round(((originalPrice - dealPrice) / originalPrice) * 100);
  return Math.max(0, Math.min(100, pct));
};

export const computeDealPriceFromDiscount = (originalPrice: number, discountPercentage: number): number => {
  if (!Number.isFinite(originalPrice) || originalPrice <= 0) return 0;
  const clampedPct = Math.max(0, Math.min(100, Number.isFinite(discountPercentage) ? discountPercentage : 0));
  const discountAmount = Math.round((originalPrice * clampedPct) / 100);
  return Math.max(0, originalPrice - discountAmount);
};

export const DEALS_UPDATED_EVENT = 'qs:deals-updated';

export const notifyDealsUpdated = (): void => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DEALS_UPDATED_EVENT));
  }
};
