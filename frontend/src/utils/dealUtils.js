"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notifyDealsUpdated = exports.DEALS_UPDATED_EVENT = exports.computeDealPriceFromDiscount = exports.computeDiscountPercentage = exports.formatISTReadable = exports.parseISTInputToISO = exports.formatTimestampToISTInput = exports.calculateCountdown = exports.evaluateDealWindow = exports.parseTimestampMs = exports.getAuthoritativeNowMs = exports.syncServerTime = void 0;
const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata is permanently UTC+05:30 (no DST)
// Monotonic server-time anchor so client device clock changes cannot extend deals
let anchorServerMs = null;
let anchorPerfMs = null;
const syncServerTime = (serverTimeMs) => {
    if (serverTimeMs === undefined || serverTimeMs === null)
        return;
    const parsed = typeof serverTimeMs === 'number' ? serverTimeMs : Date.parse(String(serverTimeMs));
    if (!Number.isFinite(parsed))
        return;
    anchorServerMs = parsed;
    anchorPerfMs = typeof performance !== 'undefined' ? performance.now() : null;
};
exports.syncServerTime = syncServerTime;
const getAuthoritativeNowMs = () => {
    if (anchorServerMs !== null && anchorPerfMs !== null && typeof performance !== 'undefined') {
        const elapsed = Math.max(0, performance.now() - anchorPerfMs);
        return anchorServerMs + elapsed;
    }
    return Date.now();
};
exports.getAuthoritativeNowMs = getAuthoritativeNowMs;
const parseTimestampMs = (value) => {
    if (value === undefined || value === null || value === '')
        return null;
    if (typeof value === 'number')
        return Number.isFinite(value) ? value : NaN;
    if (value instanceof Date)
        return Number.isFinite(value.getTime()) ? value.getTime() : NaN;
    const parsed = Date.parse(String(value));
    return Number.isFinite(parsed) ? parsed : NaN;
};
exports.parseTimestampMs = parseTimestampMs;
const evaluateDealWindow = (deal, nowMs = (0, exports.getAuthoritativeNowMs)()) => {
    if (!deal || deal.active === false) {
        return { status: 'inactive', isActive: false, startMs: null, endMs: null, remainingMs: 0 };
    }
    const startMs = (0, exports.parseTimestampMs)(deal.startTime);
    const endMs = (0, exports.parseTimestampMs)(deal.endTime);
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
exports.evaluateDealWindow = evaluateDealWindow;
const calculateCountdown = (targetEndMs, nowMs = (0, exports.getAuthoritativeNowMs)()) => {
    if (targetEndMs === undefined ||
        targetEndMs === null ||
        !Number.isFinite(targetEndMs) ||
        !Number.isFinite(nowMs) ||
        nowMs >= targetEndMs) {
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
exports.calculateCountdown = calculateCountdown;
/**
 * Formats any timestamp into a `YYYY-MM-DDTHH:mm` string in Asia/Kolkata (IST)
 * suitable for `<input type="datetime-local" />`.
 */
const formatTimestampToISTInput = (value) => {
    const ms = (0, exports.parseTimestampMs)(value);
    if (ms === null || Number.isNaN(ms))
        return '';
    return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 16);
};
exports.formatTimestampToISTInput = formatTimestampToISTInput;
/**
 * Parses an `<input type="datetime-local" />` string (`YYYY-MM-DDTHH:mm`) as IST (+05:30)
 * and returns an unambiguous UTC ISO string.
 */
const parseISTInputToISO = (value) => {
    if (!value || !value.trim())
        return undefined;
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
exports.parseISTInputToISO = parseISTInputToISO;
const formatISTReadable = (value) => {
    const ms = (0, exports.parseTimestampMs)(value);
    if (ms === null || Number.isNaN(ms))
        return 'Not set';
    return `${new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(new Date(ms))} IST`;
};
exports.formatISTReadable = formatISTReadable;
const computeDiscountPercentage = (originalPrice, dealPrice) => {
    if (!Number.isFinite(originalPrice) || !Number.isFinite(dealPrice) || originalPrice <= 0 || dealPrice >= originalPrice) {
        return 0;
    }
    const pct = Math.round(((originalPrice - dealPrice) / originalPrice) * 100);
    return Math.max(0, Math.min(100, pct));
};
exports.computeDiscountPercentage = computeDiscountPercentage;
const computeDealPriceFromDiscount = (originalPrice, discountPercentage) => {
    if (!Number.isFinite(originalPrice) || originalPrice <= 0)
        return 0;
    const clampedPct = Math.max(0, Math.min(100, Number.isFinite(discountPercentage) ? discountPercentage : 0));
    const discountAmount = Math.round((originalPrice * clampedPct) / 100);
    return Math.max(0, originalPrice - discountAmount);
};
exports.computeDealPriceFromDiscount = computeDealPriceFromDiscount;
exports.DEALS_UPDATED_EVENT = 'qs:deals-updated';
const notifyDealsUpdated = () => {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(exports.DEALS_UPDATED_EVENT));
    }
};
exports.notifyDealsUpdated = notifyDealsUpdated;
