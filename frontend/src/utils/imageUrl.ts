import { API_BASE_URL } from '../config/api';

const DEFAULT_FALLBACK_IMAGE =
  'data:image/svg+xml;charset=UTF-8,%3Csvg%20width%3D%22400%22%20height%3D%22400%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20400%20400%22%3E%3Crect%20fill%3D%22%23f1f5f9%22%20width%3D%22400%22%20height%3D%22400%22%2F%3E%3Ctext%20fill%3D%22%2394a3b8%22%20font-family%3D%22sans-serif%22%20font-size%3D%2216%22%20font-weight%3D%22bold%22%20x%3D%2250%25%22%20y%3D%2250%25%22%20text-anchor%3D%22middle%22%20dominant-baseline%3D%22middle%22%3ENo%20Image%20Available%3C%2Ftext%3E%3C%2Fsvg%3E';

export type ImageInput = string | { url?: string | null; publicId?: string | null } | null | undefined;

export const extractImageUrl = (input: ImageInput): string => {
  if (!input) return '';
  if (typeof input === 'string') return input.trim();
  if (typeof input === 'object' && typeof input.url === 'string') {
    return input.url.trim();
  }
  return '';
};

/**
 * Normalizes any image URL for customer delivery:
 * 1. Cloudflare R2 URLs (https://...) are served directly from Cloudflare Edge CDN.
 * 2. External CDN URLs (Unsplash, etc.) are served directly.
 * 3. Legacy relative paths (/uploads/...) are prefixed with API_BASE_URL if present.
 */
export const getImageUrl = (url?: ImageInput): string => {
  const raw = extractImageUrl(url);
  if (!raw) {
    return DEFAULT_FALLBACK_IMAGE;
  }

  // Already a full Cloudflare R2 / CDN / external URL
  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  // Legacy local upload path
  if (raw.startsWith('/uploads/')) {
    if (API_BASE_URL) {
      return `${API_BASE_URL}${raw}`;
    }
    return raw;
  }

  // Relative path or raw key
  if (raw.startsWith('/')) {
    return API_BASE_URL ? `${API_BASE_URL}${raw}` : raw;
  }

  return raw;
};
