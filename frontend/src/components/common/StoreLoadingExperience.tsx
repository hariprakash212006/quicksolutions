import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useIsFetching } from '@tanstack/react-query';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { RefreshCw, PackageSearch } from 'lucide-react';
import {
  BRAND_SPLASH_MAX_MS,
  STORE_QUERY_KEYS,
  type LoadingStage,
} from '../../hooks/useStoreQueries';
import { useCMSQuery, useCategoriesTreeQuery } from '../../hooks/useStoreQueries';

const STORE_BOOT_PREFIXES = ['/', '/shop', '/product'];

function isStorefrontRoute(pathname: string): boolean {
  if (pathname === '/') return true;
  return STORE_BOOT_PREFIXES.some(
    (prefix) => prefix !== '/' && (pathname === prefix || pathname.startsWith(`${prefix}/`))
  );
}

/**
 * Stage 1 — Initial Branded Loading Overlay.
 * Runs in parallel with initial backend requests and NEVER introduces an artificial delay:
 * - Dismisses immediately when backend data arrives (even in < 200ms).
 * - Smoothly hands off to Stage 2 (layout + skeletons) after BRAND_SPLASH_MAX_MS (1.8s)
 *   if the backend is still waking up.
 * - Never blocks static routes (/about, /faq, /login, policies).
 */
export const BrandBootOverlay: React.FC = () => {
  const { pathname } = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const [bootFinished, setBootFinished] = useState(() => !isStorefrontRoute(pathname));
  const [splashExpired, setSplashExpired] = useState(false);

  const cmsQuery = useCMSQuery();
  const categoriesQuery = useCategoriesTreeQuery();
  const activeProductFetches = useIsFetching({ queryKey: ['products'] });
  const activeProductDetailFetches = useIsFetching({ queryKey: ['product'] });

  const isStoreRoute = isStorefrontRoute(pathname);
  const coreReady = !cmsQuery.isPending && !categoriesQuery.isPending;
  const routeProductsReady =
    activeProductFetches === 0 && activeProductDetailFetches === 0;

  useEffect(() => {
    if (bootFinished) return;

    if (!isStoreRoute) {
      setBootFinished(true);
      return;
    }

    if (coreReady && routeProductsReady) {
      setBootFinished(true);
    }
  }, [bootFinished, isStoreRoute, coreReady, routeProductsReady]);

  useEffect(() => {
    if (bootFinished || !isStoreRoute) return;

    const timer = window.setTimeout(() => {
      setSplashExpired(true);
      setBootFinished(true);
    }, BRAND_SPLASH_MAX_MS);

    return () => window.clearTimeout(timer);
  }, [bootFinished, isStoreRoute]);

  const showOverlay = !bootFinished && !splashExpired && isStoreRoute;

  return (
    <AnimatePresence>
      {showOverlay && (
        <motion.div
          key="brand-boot-overlay"
          initial={{ opacity: 1 }}
          exit={
            prefersReducedMotion
              ? { opacity: 0, transition: { duration: 0.05 } }
              : { opacity: 0, scale: 1.015, transition: { duration: 0.25, ease: 'easeOut' } }
          }
          className="fixed inset-0 z-[500] flex flex-col items-center justify-center bg-slate-50 dark:bg-slateCustom-950 px-6 select-none"
          role="status"
          aria-busy="true"
          aria-live="polite"
          aria-label="Loading Quick Solutions store"
        >
          {/* Subtle ambient radial glow matching existing brand palette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden flex items-center justify-center"
          >
            <div className="w-64 h-64 sm:w-80 sm:h-80 rounded-full bg-brand-500/15 dark:bg-brand-500/20 blur-[90px]" />
            <div className="absolute w-48 h-48 sm:w-64 sm:h-64 rounded-full bg-cyan-500/10 dark:bg-cyan-500/15 blur-[70px] translate-x-10 translate-y-8" />
          </div>

          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.05 : 0.35, ease: 'easeOut' }}
            className="relative z-10 flex flex-col items-center text-center max-w-xs w-full"
          >
            {/* Existing brand logo with subtle shimmer sheen */}
            <div className="relative p-4 sm:p-5 rounded-3xl bg-white/80 dark:bg-slate-900/75 border border-slate-200/70 dark:border-white/10 shadow-premium backdrop-blur-xl overflow-hidden">
              <img
                src="/logo/logo.png"
                alt="Quick Solutions"
                fetchPriority="high"
                className={`w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 object-contain drop-shadow-sm dark:drop-shadow-[0_6px_20px_rgba(90,123,243,0.28)] ${
                  prefersReducedMotion ? '' : 'animate-logo-breathe'
                }`}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  e.currentTarget.nextElementSibling?.classList.remove('hidden');
                }}
              />
              <div className="hidden w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-brand-600 text-white font-black text-2xl flex items-center justify-center">
                QS
              </div>

              {!prefersReducedMotion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 dark:via-white/15 to-transparent animate-logo-sheen"
                />
              )}
            </div>

            <div className="mt-5 space-y-1">
              <p className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white">
                QUICK SOLUTIONS
              </p>
              <p className="text-[10px] sm:text-[11px] font-bold tracking-[0.22em] text-brand-600 dark:text-brand-400 uppercase">
                SECURITY • SOLAR • RO
              </p>
            </div>

            {/* Minimal indeterminate progress bar */}
            <div className="mt-5 w-36 sm:w-44 h-1 rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full w-full rounded-full bg-gradient-to-r from-brand-500 via-cyan-400 to-brand-500 ${
                  prefersReducedMotion ? 'opacity-80' : 'animate-indeterminate-bar'
                }`}
              />
            </div>

            <span className="sr-only">Loading store products and catalog</span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/**
 * Stage 3 — Reassuring slow-delay / retrying notice using the existing logo.
 * Shown only when backend takes longer than expected (> 6.5s) or during automatic retry.
 */
export const SlowLoadingNotice: React.FC<{
  stage: LoadingStage;
  className?: string;
}> = ({ stage, className = '' }) => {
  if (stage !== 'slow' && stage !== 'retrying') return null;

  const message =
    stage === 'slow'
      ? 'Taking a little longer than usual...'
      : 'Connecting to the store...';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-center gap-3 px-4 py-3 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-brand-200/70 dark:border-brand-800/50 shadow-soft backdrop-blur-md text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 ${className}`}
    >
      <img
        src="/logo/logo.png"
        alt=""
        aria-hidden="true"
        className="w-6 h-6 object-contain shrink-0 animate-pulse"
      />
      <span>{message}</span>
    </div>
  );
};

/**
 * Stage 4 — Accessible Backend Failure State with Retry button.
 * Never exposes stack traces, DB errors, or API URLs.
 */
export const StoreErrorState: React.FC<{
  onRetry: () => void;
  isRetrying?: boolean;
  title?: string;
  description?: string;
  compact?: boolean;
}> = ({
  onRetry,
  isRetrying = false,
  title = 'Unable to load the store right now.',
  description = 'Please check your connection and try again.',
  compact = false,
}) => (
  <div
    role="alert"
    aria-live="polite"
    className={`bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl text-center shadow-soft flex flex-col items-center justify-center ${
      compact ? 'p-8 sm:p-10' : 'p-10 sm:p-14'
    }`}
  >
    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/60 dark:border-slate-700/60 mb-4">
      <img
        src="/logo/logo.png"
        alt="Quick Solutions"
        className="w-12 h-12 sm:w-14 sm:h-14 object-contain"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    </div>
    <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
      {title}
    </h3>
    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-md">
      {description}
    </p>
    <button
      type="button"
      onClick={onRetry}
      disabled={isRetrying}
      className="mt-5 inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-md transition active:scale-95"
    >
      <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
      <span>{isRetrying ? 'Retrying...' : 'Retry'}</span>
    </button>
  </div>
);

/**
 * Empty database / empty results state.
 */
export const StoreEmptyState: React.FC<{
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({
  title = 'No products found.',
  description = 'Check back soon for new arrivals.',
  actionLabel,
  onAction,
}) => (
  <div className="bg-white dark:bg-slate-900 rounded-2xl p-12 sm:p-16 text-center border border-slate-200 dark:border-slate-800 space-y-3">
    <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto">
      <PackageSearch className="w-7 h-7 text-slate-400 dark:text-slate-500" />
    </div>
    <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">{title}</h3>
    {description && <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>}
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-2 px-5 py-2.5 bg-brand-600 text-white text-xs font-semibold rounded-xl hover:bg-brand-500 transition"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

/**
 * Stage 2 Skeletons matching exact storefront layout & responsive grids.
 */
export const ProductCardSkeleton: React.FC<{ horizontalScrollItem?: boolean }> = ({
  horizontalScrollItem = false,
}) => (
  <div
    className={`rounded-3xl overflow-hidden border border-slate-200/60 dark:border-slate-800/60 bg-white dark:bg-slate-900/50 ${
      horizontalScrollItem ? 'snap-center shrink-0 w-[75vw] sm:w-[40vw] lg:w-auto' : ''
    }`}
    aria-hidden="true"
  >
    <div className="skeleton aspect-[4/3] sm:aspect-square rounded-none" />
    <div className="p-3 sm:p-5 space-y-2.5">
      <div className="skeleton h-3 rounded-full w-1/3" />
      <div className="skeleton h-4 sm:h-5 rounded-full w-4/5" />
      <div className="skeleton h-4 rounded-full w-2/3" />
      <div className="pt-2 flex items-center justify-between gap-3">
        <div className="skeleton h-6 rounded-full w-1/3" />
        <div className="skeleton h-9 w-9 rounded-full shrink-0" />
      </div>
    </div>
  </div>
);

export const CategoryGridSkeleton: React.FC = () => (
  <div
    className="flex overflow-x-auto pb-6 gap-4 md:grid md:grid-cols-3 lg:grid-cols-6 md:gap-4 lg:gap-5 md:pb-0 scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0"
    aria-hidden="true"
  >
    {[1, 2, 3, 4, 5, 6].map((i) => (
      <div
        key={i}
        className="shrink-0 w-[75vw] sm:w-[40vw] md:w-auto h-48 sm:h-64 md:h-72 rounded-2xl sm:rounded-3xl skeleton"
      />
    ))}
  </div>
);

export const HeroSkeleton: React.FC<{ stage?: LoadingStage }> = ({ stage = 'loading' }) => (
  <section
    className="relative min-h-[520px] sm:h-[85vh] sm:min-h-[600px] py-14 sm:py-0 flex items-center justify-center overflow-hidden bg-slate-900"
    aria-busy="true"
    aria-label="Loading storefront banner"
  >
    <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-900 to-brand-950" />
    <div className="max-w-7xl mx-auto px-4 w-full relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
      <div className="lg:col-span-7 space-y-6">
        <div className="inline-flex items-center gap-3 glass-dark px-4 py-2 rounded-full border-brand-500/30">
          <img
            src="/logo/logo.png"
            alt="Quick Solutions"
            className="w-6 h-6 object-contain drop-shadow-sm"
          />
          <span className="text-xs font-bold tracking-widest text-slate-300 uppercase">
            Quick Solutions
          </span>
        </div>

        <div className="space-y-3">
          <div className="h-10 sm:h-12 w-11/12 max-w-xl rounded-2xl bg-slate-800/80 animate-pulse" />
          <div className="h-10 sm:h-12 w-3/4 max-w-md rounded-2xl bg-slate-800/80 animate-pulse" />
        </div>
        <div className="space-y-2 max-w-xl">
          <div className="h-4 w-full rounded-full bg-slate-800/60 animate-pulse" />
          <div className="h-4 w-5/6 rounded-full bg-slate-800/60 animate-pulse" />
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <div className="h-12 sm:h-14 w-full sm:w-48 rounded-full bg-slate-800/80 animate-pulse" />
          <div className="h-12 sm:h-14 w-full sm:w-44 rounded-full bg-slate-800/60 animate-pulse" />
        </div>

        <SlowLoadingNotice stage={stage} className="!bg-slate-800/90 !border-slate-700 !text-slate-200 max-w-fit" />
      </div>

      <div className="hidden lg:flex lg:col-span-5 justify-center items-center">
        <div className="w-full max-w-md p-8 rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/10 shadow-2xl flex flex-col items-center space-y-6">
          <img
            src="/logo/logo.png"
            alt="Quick Solutions"
            className="w-36 h-36 object-contain drop-shadow-[0_10px_25px_rgba(255,255,255,0.18)]"
          />
          <div className="space-y-2 text-center">
            <h3 className="text-2xl font-black text-white tracking-tight">Quick Solutions</h3>
            <p className="text-xs font-bold text-brand-400 uppercase tracking-widest">
              All Solutions At One Call
            </p>
          </div>
          <div className="w-full pt-4 border-t border-white/10 grid grid-cols-3 gap-2">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-14 rounded-2xl bg-white/5 animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    </div>
  </section>
);

export const ProductDetailSkeleton: React.FC<{ stage?: LoadingStage }> = ({ stage = 'loading' }) => (
  <div className="max-w-7xl mx-auto px-4 py-12 space-y-6" aria-busy="true" aria-label="Loading product details">
    <SlowLoadingNotice stage={stage} className="max-w-md mx-auto" />
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
      <div className="aspect-square skeleton rounded-2xl" />
      <div className="space-y-4">
        <div className="skeleton h-6 rounded-full w-28" />
        <div className="skeleton h-9 rounded-xl w-full" />
        <div className="skeleton h-8 rounded-xl w-4/5" />
        <div className="skeleton h-28 rounded-2xl w-full mt-4" />
        <div className="skeleton h-4 rounded-full w-3/4" />
        <div className="skeleton h-12 rounded-xl w-full mt-6" />
        <div className="skeleton h-12 rounded-xl w-full" />
      </div>
    </div>
  </div>
);

export { STORE_QUERY_KEYS };
