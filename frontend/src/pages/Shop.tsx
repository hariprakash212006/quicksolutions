import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useParams, useNavigate, Link } from 'react-router-dom';
import { ProductCard } from '../components/product/ProductCard';
import {
  Filter,
  RefreshCw,
  X,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  Layers,
  LayoutGrid,
  Home as HomeIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Product, Category } from '../types';
import { extractImageUrl, getImageUrl } from '../utils/imageUrl';
import {
  buildCategoryTree,
  getCategoryAncestors,
  getCategoryShopPath,
} from '../utils/categoryTree';
import {
  useCategoriesTreeQuery,
  useProductsPageQuery,
  useProgressiveLoadingState,
} from '../hooks/useStoreQueries';
import {
  ProductCardSkeleton,
  SlowLoadingNotice,
  StoreErrorState,
  StoreEmptyState,
} from '../components/common/StoreLoadingExperience';

/* ── Recursive Sidebar Tree Item ── */
interface SidebarTreeNodeProps {
  node: Category;
  depth: number;
  selectedId?: string;
  ancestorIds: Set<string>;
  onSelect: (cat: Category) => void;
}
const SidebarTreeNode: React.FC<SidebarTreeNodeProps> = ({
  node,
  depth,
  selectedId,
  ancestorIds,
  onSelect,
}) => {
  const isSelected = selectedId === node._id;
  const isInPath = ancestorIds.has(node._id);
  const [expanded, setExpanded] = useState(isInPath);

  useEffect(() => {
    if (isInPath) setExpanded(true);
  }, [isInPath]);

  const hasChildren = Boolean(node.children && node.children.length > 0);

  return (
    <div className="space-y-0.5">
      <div className="flex items-center gap-1" style={{ paddingLeft: `${depth * 12}px` }}>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded transition"
            aria-label={expanded ? 'Collapse' : 'Expand'}
          >
            <ChevronRight
              className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`}
            />
          </button>
        ) : (
          <span className="w-5.5 inline-block" />
        )}
        <button
          type="button"
          onClick={() => onSelect(node)}
          className={`flex-1 text-left text-xs px-2.5 py-1.5 rounded-lg transition font-medium truncate ${
            isSelected
              ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 font-bold'
              : isInPath
              ? 'text-brand-600 dark:text-brand-400 font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          {node.name}
        </button>
      </div>
      {hasChildren && expanded && (
        <div className="space-y-0.5">
          {node.children!.map((child) => (
            <SidebarTreeNode
              key={child._id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              ancestorIds={ancestorIds}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/* ── Sidebar Content ── */
interface SidebarProps {
  categoryTree: Category[];
  selectedCategory: Category | null;
  ancestorIds: Set<string>;
  brandParam: string;
  minPrice: string;
  maxPrice: string;
  keyword: string;
  onSelectCategory: (cat: Category | null) => void;
  updateFilter: (k: string, v: string) => void;
  clearAllFilters: () => void;
  onClose?: () => void;
}
const SidebarFilters: React.FC<SidebarProps> = ({
  categoryTree,
  selectedCategory,
  ancestorIds,
  brandParam,
  minPrice,
  maxPrice,
  keyword,
  onSelectCategory,
  updateFilter,
  clearAllFilters,
  onClose,
}) => {
  const hasFilters = !!(selectedCategory || brandParam || minPrice || maxPrice || keyword);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <Filter className="w-4 h-4 text-brand-600 dark:text-brand-400" /> Filters
        </h3>
        <div className="flex items-center gap-2">
          {hasFilters && (
            <button
              onClick={clearAllFilters}
              className="text-xs text-red-500 font-semibold hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Clear
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Category Hierarchy */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Categories
        </h4>
        <div className="space-y-1 max-h-72 overflow-y-auto pr-1">
          <button
            onClick={() => {
              onSelectCategory(null);
              onClose?.();
            }}
            className={`w-full text-left text-xs px-3 py-2 rounded-lg transition font-medium ${
              !selectedCategory
                ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            All Categories
          </button>
          {categoryTree.map((cat) => (
            <SidebarTreeNode
              key={cat._id}
              node={cat}
              depth={0}
              selectedId={selectedCategory?._id}
              ancestorIds={ancestorIds}
              onSelect={(c) => {
                onSelectCategory(c);
                onClose?.();
              }}
            />
          ))}
        </div>
      </div>

      {/* Brand */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Popular Brands
        </h4>
        {['CP Plus', 'Hikvision', 'Dahua', 'UNV', 'Aqua Fresh', 'Luminous', 'Seagate'].map(
          (brand) => (
            <label
              key={brand}
              className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer group"
            >
              <input
                type="radio"
                name="brand"
                checked={brandParam.toLowerCase() === brand.toLowerCase()}
                onChange={() =>
                  updateFilter(
                    'brand',
                    brandParam.toLowerCase() === brand.toLowerCase() ? '' : brand
                  )
                }
                className="rounded text-brand-600 focus:ring-brand-500"
              />
              <span className="group-hover:text-brand-600 dark:group-hover:text-brand-400 transition">
                {brand}
              </span>
            </label>
          )
        )}
      </div>

      {/* Price Range */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Price Range (₹)
        </h4>
        <div className="flex items-center gap-2">
          <input
            type="number"
            placeholder="Min"
            value={minPrice}
            onChange={(e) => updateFilter('minPrice', e.target.value)}
            className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-brand-500"
          />
          <span className="text-slate-400 font-bold">–</span>
          <input
            type="number"
            placeholder="Max"
            value={maxPrice}
            onChange={(e) => updateFilter('maxPrice', e.target.value)}
            className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════ */
export const Shop: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useParams<{ '*': string }>();
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const keyword = searchParams.get('keyword') || '';
  const queryCategoryParam = searchParams.get('category') || '';
  const brandParam = searchParams.get('brand') || '';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const featuredParam = searchParams.get('featured') || '';
  const bestSellerParam = searchParams.get('bestSeller') || '';
  const sort = searchParams.get('sort') || 'newest';

  const pathSegments = useMemo(() => {
    const raw = params['*'] || '';
    return raw
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [params]);

  const categoriesQuery = useCategoriesTreeQuery();
  const categories = categoriesQuery.data?.categories ?? [];
  const categoriesLoading = categoriesQuery.isPending && categories.length === 0;

  const categoryTree = useMemo(() => buildCategoryTree(categories, false), [categories]);

  // Determine active category from URL path (/shop/a/b/c) or legacy ?category=slug
  const selectedCategory: Category | null = useMemo(() => {
    if (categories.length === 0) return null;
    if (pathSegments.length > 0) {
      const targetSlug = pathSegments[pathSegments.length - 1].toLowerCase();
      return categories.find((c) => c.slug.toLowerCase() === targetSlug) || null;
    }
    if (queryCategoryParam) {
      return (
        categories.find((c) => c.slug.toLowerCase() === queryCategoryParam.toLowerCase()) ||
        null
      );
    }
    return null;
  }, [categories, pathSegments, queryCategoryParam]);

  const activeCategorySlug =
    selectedCategory?.slug ||
    (pathSegments.length > 0 ? pathSegments[pathSegments.length - 1] : queryCategoryParam);

  // Ancestor breadcrumb chain from root down to selected category
  const breadcrumbs = useMemo(() => {
    if (!selectedCategory) return [];
    return getCategoryAncestors(categories, selectedCategory._id);
  }, [categories, selectedCategory]);

  const ancestorIds = useMemo(
    () => new Set(breadcrumbs.map((b) => b._id)),
    [breadcrumbs]
  );

  // Build drill-down subcategory levels below the root bar for unlimited nesting
  const subLevels = useMemo(() => {
    if (breadcrumbs.length === 0) return [];
    const levels: Array<{ parent: Category; items: Category[]; activeChildId?: string }> = [];

    for (let i = 0; i < breadcrumbs.length; i++) {
      const parent = breadcrumbs[i];
      const children = categories
        .filter(
          (c) =>
            c.parentId === parent._id && c.active !== false && c.status !== 'inactive'
        )
        .sort(
          (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)
        );
      if (children.length > 0) {
        levels.push({
          parent,
          items: children,
          activeChildId: breadcrumbs[i + 1]?._id,
        });
      }
    }

    return levels;
  }, [breadcrumbs, categories]);

  const navigateToCategory = (cat: Category | null) => {
    const np = new URLSearchParams(searchParams);
    np.delete('category');
    const qs = np.toString();
    const targetPath = cat ? getCategoryShopPath(categories, cat._id) : '/shop';
    navigate(qs ? `${targetPath}?${qs}` : targetPath);
  };

  const filterKey = useMemo(
    () =>
      JSON.stringify({
        keyword,
        activeCategorySlug,
        brandParam,
        minPrice,
        maxPrice,
        featuredParam,
        bestSellerParam,
        sort,
      }),
    [keyword, activeCategorySlug, brandParam, minPrice, maxPrice, featuredParam, bestSellerParam, sort]
  );

  const [pagesCache, setPagesCache] = useState<{
    filterKey: string;
    pages: Record<number, Product[]>;
  }>({ filterKey, pages: {} });

  useEffect(() => {
    setPage(1);
    setPagesCache({ filterKey, pages: {} });
  }, [filterKey]);

  const productsQuery = useProductsPageQuery({
    keyword: keyword || undefined,
    category: activeCategorySlug || undefined,
    brand: brandParam || undefined,
    minPrice: minPrice || undefined,
    maxPrice: maxPrice || undefined,
    featured: featuredParam || undefined,
    sort,
    page,
  });

  useEffect(() => {
    if (!productsQuery.data?.products) return;
    setPagesCache((prev) => {
      const basePages = prev.filterKey === filterKey ? prev.pages : {};
      return {
        filterKey,
        pages: {
          ...basePages,
          [page]: productsQuery.data.products,
        },
      };
    });
  }, [productsQuery.data, filterKey, page]);

  const products = useMemo(() => {
    if (pagesCache.filterKey === filterKey) {
      const orderedPages = Object.keys(pagesCache.pages)
        .map(Number)
        .sort((a, b) => a - b);
      if (orderedPages.length > 0) {
        const seen = new Set<string>();
        const merged: Product[] = [];
        for (const pNum of orderedPages) {
          for (const item of pagesCache.pages[pNum] || []) {
            if (!seen.has(item._id)) {
              seen.add(item._id);
              merged.push(item);
            }
          }
        }
        return merged;
      }
    }
    return productsQuery.data?.products ?? [];
  }, [pagesCache, filterKey, productsQuery.data]);

  const total = productsQuery.data?.total ?? 0;
  const loading = productsQuery.isPending || productsQuery.isFetching;

  const productsState = useProgressiveLoadingState({
    isPending: productsQuery.isPending,
    isFetching: productsQuery.isFetching,
    isError: productsQuery.isError,
    hasData: products.length > 0 || productsQuery.isSuccess,
    failureCount: productsQuery.failureCount,
  });

  const updateFilter = (key: string, value: string) => {
    const np = new URLSearchParams(searchParams);
    if (value) np.set(key, value);
    else np.delete(key);
    setSearchParams(np);
  };

  const clearAllFilters = () => {
    navigate('/shop');
  };

  /* Active filter chips */
  const activeFilters = [
    selectedCategory && {
      key: 'category',
      label: `Category: ${selectedCategory.name}`,
    },
    brandParam && { key: 'brand', label: `Brand: ${brandParam}` },
    (minPrice || maxPrice) && {
      key: 'price',
      label: `₹${minPrice || '0'} – ₹${maxPrice || '∞'}`,
    },
    keyword && { key: 'keyword', label: `Search: "${keyword}"` },
    featuredParam === 'true' && { key: 'featured', label: 'Featured Only' },
  ].filter(Boolean) as { key: string; label: string }[];

  const rootCategories = categoryTree;
  const activeRootId = breadcrumbs[0]?._id;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 pt-4 sm:pt-8 pb-24 lg:pb-8 space-y-6">
      {/* ── Dynamic Breadcrumbs ── */}
      <nav
        className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
        aria-label="Breadcrumb"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-1 hover:text-brand-600 dark:hover:text-brand-400 transition font-medium"
        >
          <HomeIcon className="w-3.5 h-3.5" />
          <span>Home</span>
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <Link
          to="/shop"
          className={`transition font-medium ${
            breadcrumbs.length === 0
              ? 'text-slate-900 dark:text-white font-bold'
              : 'hover:text-brand-600 dark:hover:text-brand-400'
          }`}
        >
          Shop
        </Link>
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          const path = `/shop/${breadcrumbs
            .slice(0, idx + 1)
            .map((b) => b.slug)
            .join('/')}`;
          return (
            <React.Fragment key={crumb._id}>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              {isLast ? (
                <span className="text-slate-900 dark:text-white font-bold">
                  {crumb.name}
                </span>
              ) : (
                <Link
                  to={path}
                  className="hover:text-brand-600 dark:hover:text-brand-400 transition font-medium"
                >
                  {crumb.name}
                </Link>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {/* ── Header Banner ── */}
      <div className="bg-gradient-to-r from-slate-900 to-brand-950 text-white rounded-2xl p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-slate-800 relative overflow-hidden">
        <div className="absolute right-0 top-0 w-64 h-64 rounded-full bg-brand-700/20 blur-[60px] pointer-events-none" />
        <div className="relative z-10">
          <h1 className="text-2xl md:text-3xl font-extrabold">
            {selectedCategory ? selectedCategory.name : 'All Security & Purifier Products'}
          </h1>
          <p className="text-slate-300 text-xs md:text-sm mt-1 max-w-2xl">
            {selectedCategory?.description ||
              'Browse our full catalog of CCTV Cameras, DVR/NVR Systems, RO Water Purifiers, Biometrics, UPS Inverters & Batteries'}
          </p>
        </div>
        <div className="relative z-10 text-xs text-slate-200 bg-slate-800/80 px-4 py-2 rounded-xl border border-slate-700 font-semibold self-start md:self-auto shrink-0">
          {total} {total === 1 ? 'Product' : 'Products'} Available
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* TOP CATEGORY & SUBCATEGORY NAVIGATION (Dynamic from MongoDB)          */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
        {/* Level 0: Root Categories */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <LayoutGrid className="w-3.5 h-3.5 text-brand-500" />
              Shop by Category
            </h2>
            {selectedCategory && (
              <button
                type="button"
                onClick={() => navigateToCategory(null)}
                className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
              >
                View All Categories
              </button>
            )}
          </div>

          {categoriesLoading ? (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="skeleton h-16 w-40 rounded-xl shrink-0"
                />
              ))}
            </div>
          ) : (
            <div className="flex overflow-x-auto sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3 pb-1 sm:pb-0 snap-x snap-mandatory scrollbar-hide">
              {/* All Products Tile */}
              <button
                type="button"
                onClick={() => navigateToCategory(null)}
                className={`snap-start shrink-0 min-w-[140px] sm:min-w-0 flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all ${
                  !selectedCategory
                    ? 'bg-brand-600 text-white border-brand-600 shadow-md ring-2 ring-brand-500/20'
                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700/80 hover:border-brand-400 dark:hover:border-brand-500'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    !selectedCategory
                      ? 'bg-white/20 text-white'
                      : 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400'
                  }`}
                >
                  <LayoutGrid className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-bold leading-tight truncate">
                    All Products
                  </span>
                  <span
                    className={`block text-[10px] mt-0.5 truncate ${
                      !selectedCategory ? 'text-brand-100' : 'text-slate-400'
                    }`}
                  >
                    Full Catalog
                  </span>
                </div>
              </button>

              {/* Dynamic Root Categories */}
              {rootCategories.map((cat) => {
                const isActiveRoot = activeRootId === cat._id;
                const imgSrc = extractImageUrl(cat.image);
                const childCount = cat.children?.length || 0;

                return (
                  <button
                    key={cat._id}
                    type="button"
                    onClick={() => navigateToCategory(cat)}
                    className={`snap-start shrink-0 min-w-[165px] sm:min-w-0 flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all ${
                      isActiveRoot
                        ? 'bg-brand-600 text-white border-brand-600 shadow-md ring-2 ring-brand-500/20'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700/80 hover:border-brand-400 dark:hover:border-brand-500'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-700 shrink-0 flex items-center justify-center">
                      {imgSrc ? (
                        <img
                          src={getImageUrl(imgSrc)}
                          alt={cat.name}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Layers className="w-4 h-4 text-brand-500" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs font-bold leading-tight line-clamp-2">
                        {cat.name}
                      </span>
                      {childCount > 0 && (
                        <span
                          className={`block text-[10px] mt-0.5 ${
                            isActiveRoot ? 'text-brand-100' : 'text-slate-400'
                          }`}
                        >
                          {childCount} {childCount === 1 ? 'section' : 'sections'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Dynamic Subcategory Drill-down Rows (Unlimited Depth) */}
        <AnimatePresence mode="sync">
          {subLevels.map((level, levelIdx) => (
            <motion.div
              key={level.parent._id}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 text-[10px] font-black">
                    {levelIdx + 1}
                  </span>
                  <span>{level.parent.name}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-slate-400 font-medium">Select Subcategory</span>
                </div>
                {level.activeChildId && (
                  <button
                    type="button"
                    onClick={() => navigateToCategory(level.parent)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-brand-600 dark:hover:text-brand-400 transition"
                  >
                    All in {level.parent.name}
                  </button>
                )}
              </div>

              <div className="flex overflow-x-auto sm:flex-wrap gap-2.5 pb-1 sm:pb-0 snap-x scrollbar-hide">
                {level.items.map((sub) => {
                  const isActiveSub =
                    level.activeChildId === sub._id || selectedCategory?._id === sub._id;
                  const subImg = extractImageUrl(sub.image);
                  const grandChildCount = categories.filter(
                    (c) =>
                      c.parentId === sub._id && c.active !== false && c.status !== 'inactive'
                  ).length;

                  return (
                    <button
                      key={sub._id}
                      type="button"
                      onClick={() => navigateToCategory(sub)}
                      className={`snap-start shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                        isActiveSub
                          ? 'bg-slate-900 dark:bg-brand-600 text-white border-slate-900 dark:border-brand-600 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-brand-400 hover:bg-white dark:hover:bg-slate-800'
                      }`}
                    >
                      {subImg && (
                        <img
                          src={getImageUrl(subImg)}
                          alt={sub.name}
                          loading="lazy"
                          className="w-8 h-8 rounded-lg object-cover bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-700 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <span className="block text-xs font-bold whitespace-nowrap">
                          {sub.name}
                        </span>
                        {grandChildCount > 0 && (
                          <span
                            className={`block text-[10px] ${
                              isActiveSub ? 'text-slate-300' : 'text-slate-400'
                            }`}
                          >
                            {grandChildCount} options →
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </section>

      {/* ── Active Filter Chips ── */}
      <AnimatePresence>
        {activeFilters.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-xs text-slate-500 font-medium">Active filters:</span>
            {activeFilters.map((f) => (
              <button
                key={f.key}
                onClick={() => {
                  if (f.key === 'category') navigateToCategory(null);
                  else if (f.key === 'price') {
                    const np = new URLSearchParams(searchParams);
                    np.delete('minPrice');
                    np.delete('maxPrice');
                    setSearchParams(np);
                  } else updateFilter(f.key, '');
                }}
                className="flex items-center gap-1.5 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 text-xs font-semibold px-3 py-1 rounded-full hover:bg-red-50 hover:border-red-300 hover:text-red-600 transition"
              >
                {f.label}
                <X className="w-3 h-3" />
              </button>
            ))}
            <button
              onClick={clearAllFilters}
              className="text-xs text-red-500 font-semibold hover:underline ml-1"
            >
              Clear All
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* ── Desktop Sidebar ── */}
        <div className="hidden lg:block bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 space-y-6 h-fit sticky top-28">
          <SidebarFilters
            categoryTree={categoryTree}
            selectedCategory={selectedCategory}
            ancestorIds={ancestorIds}
            brandParam={brandParam}
            minPrice={minPrice}
            maxPrice={maxPrice}
            keyword={keyword}
            onSelectCategory={navigateToCategory}
            updateFilter={updateFilter}
            clearAllFilters={clearAllFilters}
          />
        </div>

        {/* ── Product Grid & Controls ── */}
        <div className="lg:col-span-3 space-y-5">
          {/* Sort / Mobile Filter Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl px-4 py-3 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Found <strong className="text-slate-800 dark:text-white">{products.length}</strong> of{' '}
              <strong className="text-slate-800 dark:text-white">{total}</strong> items
            </span>
            <div className="flex items-center gap-3">
              {/* Mobile Filter Button */}
              <button
                onClick={() => setMobileFiltersOpen(true)}
                className="lg:hidden flex items-center gap-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-3 py-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters {activeFilters.length > 0 && `(${activeFilters.length})`}
              </button>
              {/* Sort dropdown */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">Sort:</span>
                <div className="relative">
                  <select
                    value={sort}
                    onChange={(e) => updateFilter('sort', e.target.value)}
                    className="appearance-none bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-0 text-xs font-semibold rounded-lg pl-3 pr-8 py-2 focus:outline-none cursor-pointer"
                  >
                    <option value="newest">Newest First</option>
                    <option value="price-low-high">Price: Low to High</option>
                    <option value="price-high-low">Price: High to Low</option>
                    <option value="discount">Biggest Discount (%)</option>
                    <option value="highest-rated">Highest Rated</option>
                    <option value="best-selling">Best Sellers</option>
                    <option value="name-a-z">Name: A to Z</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-2.5 pointer-events-none" />
                </div>
              </div>
            </div>
          </div>

          {/* Grid */}
          {productsState.isActivelyLoading && page === 1 ? (
            <div className="space-y-4" aria-busy="true">
              <SlowLoadingNotice stage={productsState.stage} className="max-w-fit" />
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-5">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <ProductCardSkeleton key={i} />
                ))}
              </div>
            </div>
          ) : productsState.isFatalError && page === 1 ? (
            <StoreErrorState
              onRetry={() => {
                categoriesQuery.refetch();
                productsQuery.refetch();
              }}
              isRetrying={productsQuery.isFetching || categoriesQuery.isFetching}
            />
          ) : products.length === 0 ? (
            <StoreEmptyState
              title="No products found."
              description={
                selectedCategory
                  ? `No products currently listed under "${selectedCategory.name}". Try browsing parent categories or clearing filters.`
                  : 'Try adjusting your filters or search keywords.'
              }
              actionLabel="View All Products"
              onAction={clearAllFilters}
            />
          ) : (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-5"
              >
                {products.map((product, i) => (
                  <motion.div
                    key={product._id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: (i % 6) * 0.04, duration: 0.25 }}
                  >
                    <ProductCard product={product} />
                  </motion.div>
                ))}
              </motion.div>

              {/* Load More */}
              {products.length < total && (
                <div className="text-center pt-4 space-y-3">
                  {productsQuery.isError && page > 1 && (
                    <p className="text-xs font-semibold text-red-500">
                      Unable to load more products right now.
                    </p>
                  )}
                  <button
                    onClick={() => {
                      if (productsQuery.isError) productsQuery.refetch();
                      else setPage((p) => p + 1);
                    }}
                    disabled={loading}
                    className="px-8 py-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-sm rounded-xl hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400 transition disabled:opacity-50"
                  >
                    {loading
                      ? 'Loading...'
                      : productsQuery.isError
                      ? 'Retry Loading More'
                      : `Load More (${total - products.length} remaining)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Mobile Filter Drawer ── */}
      <AnimatePresence>
        {mobileFiltersOpen && (
          <div className="fixed inset-0 z-[200] lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setMobileFiltersOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 220 }}
              className="absolute inset-y-0 left-0 w-[88vw] max-w-sm bg-white dark:bg-slate-900 shadow-2xl flex flex-col"
            >
              <div className="flex-1 overflow-y-auto p-5">
                <SidebarFilters
                  categoryTree={categoryTree}
                  selectedCategory={selectedCategory}
                  ancestorIds={ancestorIds}
                  brandParam={brandParam}
                  minPrice={minPrice}
                  maxPrice={maxPrice}
                  keyword={keyword}
                  onSelectCategory={navigateToCategory}
                  updateFilter={updateFilter}
                  clearAllFilters={clearAllFilters}
                  onClose={() => setMobileFiltersOpen(false)}
                />
              </div>
              <div className="p-4 pb-safe border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex gap-2">
                {activeFilters.length > 0 && (
                  <button
                    onClick={() => {
                      clearAllFilters();
                      setMobileFiltersOpen(false);
                    }}
                    className="flex-1 py-3 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    Reset
                  </button>
                )}
                <button
                  onClick={() => setMobileFiltersOpen(false)}
                  className="flex-[2] py-3 bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs rounded-xl shadow-md transition"
                >
                  Show Results ({total})
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
