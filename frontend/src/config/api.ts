import axios, { AxiosError } from 'axios';

/**
 * Configure global Axios defaults.
 *
 * In production on Vercel:
 *   VITE_API_URL should be set to: https://quicksolutions.onrender.com
 *   (trailing slashes are automatically sanitized).
 *
 * In local development:
 *   If VITE_API_URL is empty or not set, baseURL remains empty,
 *   allowing Vite's local dev proxy in vite.config.ts to forward /api requests.
 */
const rawBaseURL = import.meta.env.VITE_API_URL || '';
export const API_BASE_URL = rawBaseURL.replace(/\/+$/, '');

if (API_BASE_URL) {
  axios.defaults.baseURL = API_BASE_URL;
}

// Ensure credentials (cookies, sessions) are sent with cross-origin requests
axios.defaults.withCredentials = true;

// Reasonable per-attempt timeout for Render cold-start tolerance without hanging indefinitely
export const API_REQUEST_TIMEOUT_MS = 18000;
axios.defaults.timeout = API_REQUEST_TIMEOUT_MS;

const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);

/**
 * Determines whether an error is transient (cold start, network drop, timeout, gateway error)
 * and therefore safe to retry automatically.
 */
export function isTransientApiError(error: unknown): boolean {
  if (axios.isCancel(error)) return false;

  const axiosErr = error as AxiosError | undefined;
  if (!axiosErr || !axiosErr.isAxiosError) {
    return true;
  }

  // Timeout or network failure without an HTTP response (e.g. cold-start connection reset)
  if (!axiosErr.response) {
    return true;
  }

  return TRANSIENT_STATUS_CODES.has(axiosErr.response.status);
}

/**
 * Checks whether an error represents an explicit HTTP 404 Not Found.
 */
export function isNotFoundError(error: unknown): boolean {
  const axiosErr = error as AxiosError | undefined;
  return Boolean(axiosErr?.isAxiosError && axiosErr.response?.status === 404);
}

/**
 * Checks whether an error is an explicit auth rejection (401/403).
 */
export function isUnauthorizedError(error: unknown): boolean {
  const axiosErr = error as AxiosError | undefined;
  const status = axiosErr?.response?.status;
  return Boolean(axiosErr?.isAxiosError && (status === 401 || status === 403));
}

/**
 * Returns a safe, non-technical error message suitable for storefront UI.
 * Never exposes internal URLs, stack traces, or database errors.
 */
export function getSafeStoreErrorMessage(error: unknown): string {
  if (isNotFoundError(error)) {
    return 'The requested item could not be found.';
  }
  return 'Unable to load the store right now.';
}

export default axios;
export { axios as api };
