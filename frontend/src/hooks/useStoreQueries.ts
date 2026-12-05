import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import type { CMSConfig, Category, Product } from '../types';
import { DEALS_UPDATED_EVENT, syncServerTime } from '../utils/dealUtils';

export const STORE_QUERY_KEYS = {
  cms: ['cms'] as const,
  categoriesTree: ['categories', 'tree'] as const,
  featuredProducts: ['products', 'featured'] as const,
  bestSellers: ['products', 'bestSellers'] as const,
  productsList: (paramsKey: string) => ['products', 'list', paramsKey] as const,
  productDetail: (slug: string) => ['product', slug] as const,
};

export interface CategoriesTreeResult {
  tree: Category[];
  categories: Category[];
}

export interface ProductsListParams {
  keyword?: string;
  category?: string;
  brand?: string;
  minPrice?: string;
  maxPrice?: string;
  featured?: string;
  sort?: string;
  page?: number;
}

export interface ProductsListResult {
  products: Product[];
  total: number;
  page: number;
  pages: number;
}

export interface ProductDetailResult {
  product: Product;
  relatedProducts: Product[];
  categoryBreadcrumbs: Array<{ _id: string; name: string; slug: string }>;
}

/**
 * Shared CMS config query. Deduplicates /api/cms across Header, Footer, Home, DealOfTheDay, and CartContext.
 */
export function useCMSQuery() {
  return useQuery<CMSConfig | null>({
    queryKey: STORE_QUERY_KEYS.cms,
    queryFn: async ({ signal }) => {
      const res = await axios.get('/api/cms', { signal });
      if (res.data?.serverTime) syncServerTime(res.data.serverTime);
      if (!res.data?.success) {
        throw new Error('Failed to load store configuration');
      }
      return (res.data.cms as CMSConfig) ?? null;
    },
    staleTime: 30_000,
  });
}

/**
 * Shared category hierarchy query. Deduplicates /api/categories/tree across Header, Home, Shop, and Footer.
 */
export function useCategoriesTreeQuery() {
  return useQuery<CategoriesTreeResult>({
    queryKey: STORE_QUERY_KEYS.categoriesTree,
    queryFn: async ({ signal }) => {
      const res = await axios.get('/api/categories/tree', { signal });
      if (!res.data?.success) {
        throw new Error('Failed to load categories');
      }
      return {
        tree: (res.data.tree as Category[]) || [],
        categories: (res.data.categories as Category[]) || [],
      };
    },
    staleTime: 60_000,
  });
}

/**
 * Shared home product showcase query (featured or bestSeller).
 */
export function useHomeProductsQuery(kind: 'featured' | 'bestSeller') {
  const queryKey =
    kind === 'featured'
      ? STORE_QUERY_KEYS.featuredProducts
      : STORE_QUERY_KEYS.bestSellers;

  return useQuery<Product[]>({
    queryKey,
    queryFn: async ({ signal }) => {
      const params = kind === 'featured' ? { featured: 'true', limit: 4 } : { bestSeller: 'true', limit: 4 };
      const res = await axios.get('/api/products', { params, signal });
      if (res.data?.serverTime) syncServerTime(res.data.serverTime);
      if (!res.data?.success) {
        throw new Error('Failed to load products');
      }
      return (res.data.products as Product[]) || [];
    },
    staleTime: 20_000,
  });
}

/**
 * Storefront catalog query for Shop page with automatic cancellation via AbortSignal.
 */
export function useProductsPageQuery(params: ProductsListParams) {
  const queryParams = new URLSearchParams();
  if (params.keyword) queryParams.set('keyword', params.keyword);
  if (params.category) queryParams.set('category', params.category);
  if (params.brand) queryParams.set('brand', params.brand);
  if (params.minPrice) queryParams.set('minPrice', params.minPrice);
  if (params.maxPrice) queryParams.set('maxPrice', params.maxPrice);
  if (params.featured) queryParams.set('featured', params.featured);
  if (params.sort) queryParams.set('sort', params.sort);
  queryParams.set('page', String(params.page ?? 1));

  const paramsKey = queryParams.toString();

  return useQuery<ProductsListResult>({
    queryKey: STORE_QUERY_KEYS.productsList(paramsKey),
    queryFn: async ({ signal }) => {
      const res = await axios.get(`/api/products?${paramsKey}`, { signal });
      if (res.data?.serverTime) syncServerTime(res.data.serverTime);
      if (!res.data?.success) {
        throw new Error('Failed to load catalog');
      }
      const products = (res.data.products as Product[]) || [];
      const total = Number(res.data.total ?? res.data.pagination?.total ?? products.length ?? 0);
      const page = Number(res.data.pagination?.page ?? params.page ?? 1);
      const pages = Number(res.data.pagination?.pages ?? 1);
      return { products, total, page, pages };
    },
    staleTime: 15_000,
  });
}

/**
 * Single product detail query by slug.
 */
export function useProductDetailQuery(slug?: string) {
  return useQuery<ProductDetailResult>({
    queryKey: STORE_QUERY_KEYS.productDetail(slug || ''),
    enabled: Boolean(slug),
    queryFn: async ({ signal }) => {
      const res = await axios.get(`/api/products/${encodeURIComponent(slug!)}`, { signal });
      if (res.data?.serverTime) syncServerTime(res.data.serverTime);
      if (!res.data?.success || !res.data?.product) {
        throw new Error('Product not found');
      }
      return {
        product: res.data.product as Product,
        relatedProducts: (res.data.relatedProducts as Product[]) || [],
        categoryBreadcrumbs:
          (res.data.categoryBreadcrumbs as Array<{ _id: string; name: string; slug: string }>) || [],
      };
    },
    staleTime: 15_000,
  });
}

/**
 * Central listener for real-time deal expiration/changes so all active storefront
 * views revalidate cleanly without duplicating event listeners.
 */
export function useDealQueryInvalidation() {
  const qc = useQueryClient();

  useEffect(() => {
    const handleDealsUpdated = () => {
      qc.invalidateQueries({ queryKey: STORE_QUERY_KEYS.cms });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['product'] });
    };

    window.addEventListener(DEALS_UPDATED_EVENT, handleDealsUpdated);
    return () => {
      window.removeEventListener(DEALS_UPDATED_EVENT, handleDealsUpdated);
    };
  }, [qc]);
}

export type LoadingStage = 'ready' | 'loading' | 'slow' | 'retrying' | 'error';

export const BRAND_SPLASH_MAX_MS = 1800;
export const SLOW_DELAY_THRESHOLD_MS = 6500;

/**
 * Tracks how long a backend request has been pending so the UI can progress smoothly
 * from Stage 1/2 (loading/skeleton) -> Stage 3 ("Taking a little longer than usual...")
 * -> Stage 4 ("Unable to load the store right now." + Retry) without artificial delays.
 */
export function useProgressiveLoadingState(options: {
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  hasData: boolean;
  failureCount?: number;
}) {
  const { isPending, isFetching, isError, hasData, failureCount = 0 } = options;
  const isActivelyLoading = !hasData && (isPending || isFetching);
  const isFatalError = !hasData && isError && !isFetching;
  const [isSlowDelay, setIsSlowDelay] = useState(false);

  useEffect(() => {
    if (!isActivelyLoading) {
      setIsSlowDelay(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setIsSlowDelay(true);
    }, SLOW_DELAY_THRESHOLD_MS);

    return () => window.clearTimeout(timer);
  }, [isActivelyLoading]);

  let stage: LoadingStage = 'ready';
  if (isFatalError) {
    stage = 'error';
  } else if (isActivelyLoading) {
    if (isSlowDelay) stage = 'slow';
    else if (failureCount > 0 || isError) stage = 'retrying';
    else stage = 'loading';
  }

  return {
    stage,
    isActivelyLoading,
    isFatalError,
    isSlowDelay,
    isRetrying: isActivelyLoading && (failureCount > 0 || isError),
  };
}
