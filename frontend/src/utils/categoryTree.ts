import type { Category } from '../types';

export interface FlatHierarchyOption {
  _id: string;
  name: string;
  slug: string;
  depth: number;
  label: string;
  pathLabel: string;
  active: boolean;
  disabled: boolean;
}

/**
 * Builds an ordered nested tree from a flat array of categories.
 */
export const buildCategoryTree = (
  categories: Category[],
  includeInactive = false
): Category[] => {
  const filtered = includeInactive
    ? categories
    : categories.filter((c) => c.active !== false && c.status !== 'inactive');

  const map = new Map<string, Category>();
  const roots: Category[] = [];

  for (const cat of filtered) {
    map.set(cat._id, { ...cat, children: [] });
  }

  for (const cat of filtered) {
    const node = map.get(cat._id)!;
    if (cat.parentId && map.has(cat.parentId)) {
      map.get(cat.parentId)!.children!.push(node);
    } else if (!cat.parentId) {
      roots.push(node);
    } else if (includeInactive) {
      roots.push(node);
    }
  }

  const sortRecursive = (nodes: Category[]) => {
    nodes.sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)
    );
    for (const n of nodes) {
      if (n.children && n.children.length > 0) {
        sortRecursive(n.children);
      }
    }
  };

  sortRecursive(roots);
  return roots;
};

/**
 * Returns the ancestor path from root down to the given category ID.
 */
export const getCategoryAncestors = (
  categories: Category[],
  categoryId?: string | null
): Category[] => {
  if (!categoryId) return [];
  const byId = new Map(categories.map((c) => [c._id, c]));
  const chain: Category[] = [];
  const seen = new Set<string>();
  let curr = byId.get(categoryId);

  while (curr && !seen.has(curr._id)) {
    seen.add(curr._id);
    chain.unshift(curr);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }

  return chain;
};

/**
 * Returns SEO-friendly nested Shop URL for a category, e.g. /shop/cctv-camera/cp-plus/cp-plus-cameras
 */
export const getCategoryShopPath = (
  categories: Category[],
  categoryId?: string | null
): string => {
  const ancestors = getCategoryAncestors(categories, categoryId);
  if (ancestors.length === 0) return '/shop';
  return `/shop/${ancestors.map((a) => a.slug).join('/')}`;
};

/**
 * Collects a category ID and all its descendant IDs.
 */
export const getDescendantCategoryIds = (
  categories: Category[],
  rootId: string
): Set<string> => {
  const childrenMap = new Map<string, string[]>();
  for (const cat of categories) {
    if (cat.parentId) {
      if (!childrenMap.has(cat.parentId)) childrenMap.set(cat.parentId, []);
      childrenMap.get(cat.parentId)!.push(cat._id);
    }
  }

  const visited = new Set<string>([rootId]);
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const kid of childrenMap.get(curr) || []) {
      if (!visited.has(kid)) {
        visited.add(kid);
        queue.push(kid);
      }
    }
  }
  return visited;
};

/**
 * Flattens a category tree into indented dropdown options with hierarchy labels.
 */
export const flattenHierarchyOptions = (
  tree: Category[],
  options?: {
    disabledIds?: Set<string>;
    disableInactive?: boolean;
  }
): FlatHierarchyOption[] => {
  const result: FlatHierarchyOption[] = [];

  const walk = (nodes: Category[], depth: number, parentNames: string[]) => {
    for (const node of nodes) {
      const isActive = node.active !== false && node.status !== 'inactive';
      const isDisabled =
        Boolean(options?.disabledIds?.has(node._id)) ||
        Boolean(options?.disableInactive && !isActive);

      const indent = depth === 0 ? '' : `${'│   '.repeat(Math.max(0, depth - 1))}├── `;
      const pathNames = [...parentNames, node.name];

      result.push({
        _id: node._id,
        name: node.name,
        slug: node.slug,
        depth,
        label: `${indent}${node.name}${!isActive ? ' (Inactive)' : ''}`,
        pathLabel: pathNames.join(' → '),
        active: isActive,
        disabled: isDisabled,
      });

      if (node.children && node.children.length > 0) {
        walk(node.children, depth + 1, pathNames);
      }
    }
  };

  walk(tree, 0, []);
  return result;
};
