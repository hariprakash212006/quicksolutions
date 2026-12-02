import assert from 'node:assert/strict';
import {
  applyActiveDealToProduct,
  computeDealPriceFromDiscount,
  computeDiscountPercentage,
  evaluateDealWindow,
  parseTimestampMs,
  validateDealConfigPayload,
} from '../utils/dealUtils';

const runTests = () => {
  console.log('Running Backend Deal of the Day & Limited Time Deal logic tests...\n');

  // ── 1. Boundary Conditions: 10:00 AM to 11:00 AM IST (+05:30) ────────────────
  const startISO = '2026-12-02T10:00:00+05:30'; // 04:30:00Z
  const endISO = '2026-12-02T11:00:00+05:30'; // 05:30:00Z
  const dealWindow = { active: true, startTime: startISO, endTime: endISO };
  const startMs = Date.parse(startISO);
  const endMs = Date.parse(endISO);

  assert.equal(startMs, Date.parse('2026-12-02T04:30:00.000Z'));
  assert.equal(endMs, Date.parse('2026-12-02T05:30:00.000Z'));

  // 09:59:59 IST (1s before start) -> upcoming
  assert.equal(evaluateDealWindow(dealWindow, startMs - 1000).status, 'upcoming');
  assert.equal(evaluateDealWindow(dealWindow, startMs - 1000).isActive, false);

  // 10:00:00 IST (exact start) -> active
  assert.equal(evaluateDealWindow(dealWindow, startMs).status, 'active');
  assert.equal(evaluateDealWindow(dealWindow, startMs).isActive, true);

  // 10:00:01 IST (1s after start) -> active
  assert.equal(evaluateDealWindow(dealWindow, startMs + 1000).status, 'active');

  // 10:30:00 IST -> active
  assert.equal(evaluateDealWindow(dealWindow, startMs + 30 * 60 * 1000).isActive, true);

  // 10:59:59 IST (1s before end) -> active
  const oneSecBeforeEnd = evaluateDealWindow(dealWindow, endMs - 1000);
  assert.equal(oneSecBeforeEnd.isActive, true);
  assert.equal(oneSecBeforeEnd.remainingMs, 1000);

  // 11:00:00 IST (exact end) -> expired
  const atEnd = evaluateDealWindow(dealWindow, endMs);
  assert.equal(atEnd.status, 'expired');
  assert.equal(atEnd.isActive, false);
  assert.equal(atEnd.remainingMs, 0);

  // 11:00:01 IST (1s after end) -> expired, never negative
  const afterEnd = evaluateDealWindow(dealWindow, endMs + 1000);
  assert.equal(afterEnd.status, 'expired');
  assert.equal(afterEnd.remainingMs, 0);

  // ── 2. Calendar Boundaries: Midnight, Month-End, Year-End, Leap Year ─────────
  const leapWindow = {
    active: true,
    startTime: '2024-02-29T23:55:00+05:30',
    endTime: '2024-03-01T00:05:00+05:30',
  };
  const leapEval = evaluateDealWindow(leapWindow, Date.parse('2024-02-29T23:59:59+05:30'));
  assert.equal(leapEval.isActive, true);
  assert.equal(leapEval.remainingMs, 301_000);

  const yearEndWindow = {
    active: true,
    startTime: '2026-12-31T23:50:00+05:30',
    endTime: '2027-01-01T00:10:00+05:30',
  };
  assert.equal(evaluateDealWindow(yearEndWindow, Date.parse('2026-12-31T23:59:59+05:30')).isActive, true);
  assert.equal(evaluateDealWindow(yearEndWindow, Date.parse('2027-01-01T00:10:00+05:30')).status, 'expired');

  // ── 3. Test A, B, C, D — Authoritative Product Pricing & Expiry ──────────────
  const baseProduct = {
    _id: 'prod-1',
    name: 'CP Plus 4MP Camera',
    mrp: 4999,
    sellingPrice: 3999,
    discount: 20,
    stock: 10,
  };
  const activeDealConfig = {
    active: true,
    badge: 'Deal of the Day',
    productId: 'prod-1',
    originalPrice: 4999,
    dealPrice: 2499,
    discountPercentage: 50,
    startTime: startISO,
    endTime: endISO,
  };

  // Test A: Future deal (before start) -> regular price
  const futureProduct = applyActiveDealToProduct(baseProduct, activeDealConfig, startMs - 5000);
  assert.equal(futureProduct.sellingPrice, 3999);
  assert.equal(futureProduct.dealInfo, undefined);

  // Test B: Active deal -> discounted deal price
  const activeProduct = applyActiveDealToProduct(baseProduct, activeDealConfig, startMs + 5000);
  assert.equal(activeProduct.sellingPrice, 2499);
  assert.equal(activeProduct.discount, 50);
  assert.equal(activeProduct.regularSellingPrice, 3999);
  assert.equal(activeProduct.dealInfo?.active, true);

  // Test C: 1s before expiry -> still active
  assert.equal(applyActiveDealToProduct(baseProduct, activeDealConfig, endMs - 1000).sellingPrice, 2499);

  // Test D: Expired deal -> regular price restored
  const expiredProduct = applyActiveDealToProduct(baseProduct, activeDealConfig, endMs);
  assert.equal(expiredProduct.sellingPrice, 3999);
  assert.equal(expiredProduct.discount, 20);
  assert.equal(expiredProduct.dealInfo, undefined);

  // ── 4. Test I — Product-Specific / Multiple Independent Deals ─────────────────
  const otherProduct = {
    _id: 'prod-2',
    name: 'RO Water Purifier',
    mrp: 10000,
    sellingPrice: 7500,
    discount: 25,
    stock: 5,
  };
  const resolvedOther = applyActiveDealToProduct(otherProduct, activeDealConfig, startMs + 5000);
  assert.equal(resolvedOther.sellingPrice, 7500);
  assert.equal(resolvedOther.dealInfo, undefined);

  const promoDeal = {
    active: true,
    startTime: startISO,
    endTime: '2026-12-02T12:00:00+05:30',
  };
  assert.equal(evaluateDealWindow(activeDealConfig, endMs).isActive, false);
  assert.equal(evaluateDealWindow(promoDeal, endMs).isActive, true);

  // ── 5. Discount Rounding & Admin Validation & Error Handling ──────────────────
  assert.equal(computeDiscountPercentage(4999, 2499), 50);
  assert.equal(computeDealPriceFromDiscount(4999, 50), 2499);
  assert.equal(computeDiscountPercentage(1000, 1000), 0);
  assert.equal(computeDiscountPercentage(1000, 1200), 0);

  assert.ok(
    validateDealConfigPayload('Deal', { active: true, startTime: endISO, endTime: startISO })?.includes('strictly after')
  );
  assert.ok(
    validateDealConfigPayload('Deal', { active: true, endTime: undefined })?.includes('required')
  );
  assert.ok(
    validateDealConfigPayload('Deal', { active: true, endTime: endISO, originalPrice: 1000, dealPrice: 1200 })?.includes('exceed')
  );

  // Missing / invalid timestamps
  assert.equal(evaluateDealWindow({ active: true, endTime: 'not-a-date' }).status, 'invalid');
  assert.equal(evaluateDealWindow({ active: true, endTime: undefined }).status, 'invalid');
  assert.equal(Number.isNaN(parseTimestampMs('invalid-date')), true);

  console.log('ALL BACKEND DEAL LOGIC TESTS PASSED!');
};

runTests();
