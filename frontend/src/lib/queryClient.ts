import { QueryClient } from '@tanstack/react-query';
import { isTransientApiError } from '../config/api';

/**
 * Shared TanStack Query client configured for:
 * - Request deduplication across Header, Footer, Home, Shop, Cart, and DealOfTheDay
 * - Graceful Render cold-start retries with bounded exponential backoff (1s -> 2s -> 4s)
 * - Short staleTime so e-commerce pricing, deals, and stock stay synchronized
 * - Automatic revalidation on window focus and network reconnect
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (failureCount, error) => {
        if (!isTransientApiError(error)) return false;
        return failureCount < 2; // Initial attempt + up to 2 retries (3 total)
      },
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 4000),
    },
    mutations: {
      retry: false,
    },
  },
});
