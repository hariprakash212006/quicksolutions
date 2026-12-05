import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Category, { normalizeCategoryImage } from '../models/Category';
import Product from '../models/Product';
import { asyncHandler, AppError } from '../middleware/errorMiddleware';
import { deleteAssetIfUnused, deleteAssetsIfUnused } from '../services/imageAssetService';

export interface NormalizedCategory {
  _id: string;
  name: string;
  slug: string;
  parentId: string | null;
  image: { url: string; publicId: string };
  description: string;
  sortOrder: number;
  active: boolean;
  status: 'active' | 'inactive';
  seoTitle?: string;
  seoDescription?: string;
  productCount?: number;
  children?: NormalizedCategory[];
  createdAt?: Date;
  updatedAt?: Date;
}

export const slugifyText = (text: string): string =>
  text
    .toString()
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'category';

export const normalizeCategoryDoc = (doc: any): NormalizedCategory => {
  const active = doc.active !== undefined ? Boolean(doc.active) : doc.status !== 'inactive';
  return {
    _id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    parentId: doc.parentId ? String(doc.parentId) : null,
    image: normalizeCategoryImage(doc.image),
    description: doc.description || '',
    sortOrder: typeof doc.sortOrder === 'number' ? doc.sortOrder : 0,
    active,
    status: active ? 'active' : 'inactive',
    seoTitle: doc.seoTitle,
    seoDescription: doc.seoDescription,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

export const buildCategoryTree = (flat: NormalizedCategory[]): NormalizedCategory[] => {
  const map = new Map<string, NormalizedCategory>();
  const roots: NormalizedCategory[] = [];

  for (const item of flat) {
    map.set(item._id, { ...item, children: [] });
  }

  for (const item of flat) {
    const node = map.get(item._id)!;
    if (item.parentId && map.has(item.parentId)) {
      map.get(item.parentId)!.children!.push(node);
    } else if (!item.parentId) {
      roots.push(node);
    } else {
      // Parent was inactive or filtered out in public query; exclude orphan subtree from public root
      continue;
    }
  }

  const sortRecursive = (nodes: NormalizedCategory[]) => {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    for (const n of nodes) {
      if (n.children && n.children.length > 0) {
        sortRecursive(n.children);
      }
    }
  };

  sortRecursive(roots);
  return roots;
};

export const getDescendantIdsFromList = (
  categories: Array<{ _id: any; parentId?: any }>,
  rootId: string
): Set<string> => {
  const childrenByParent = new Map<string, string[]>();
  for (const cat of categories) {
    const pid = cat.parentId ? String(cat.parentId) : null;
    if (pid) {
      if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
      childrenByParent.get(pid)!.push(String(cat._id));
    }
  }

  const visited = new Set<string>([rootId]);
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const kids = childrenByParent.get(current) || [];
    for (const kid of kids) {
      if (!visited.has(kid)) {
        visited.add(kid);
        queue.push(kid);
      }
    }
  }
  return visited;
};

export const getAncestorsFromList = (
  categories: NormalizedCategory[],
  targetId: string
): NormalizedCategory[] => {
  const byId = new Map(categories.map((c) => [c._id, c]));
  const chain: NormalizedCategory[] = [];
  const seen = new Set<string>();
  let curr = byId.get(targetId);

  while (curr && !seen.has(curr._id)) {
    seen.add(curr._id);
    chain.unshift(curr);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }
  return chain;
};

const generateUniqueSlug = async (
  rawBase: string,
  excludeId?: string,
  parentSlug?: string
): Promise<string> => {
  const base = slugifyText(rawBase);
  const queryBase = (candidate: string) => {
    const q: Record<string, any> = { slug: candidate };
    if (excludeId) q._id = { $ne: excludeId };
    return Category.exists(q);
  };

  if (!(await queryBase(base))) return base;

  if (parentSlug) {
    const prefixed = `${parentSlug}-${base}`;
    if (!(await queryBase(prefixed))) return prefixed;
  }

  let counter = 2;
  while (counter < 1000) {
    const candidate = `${base}-${counter}`;
    if (!(await queryBase(candidate))) return candidate;
    counter++;
  }
  return `${base}-${Date.now()}`;
};

const validateImageInput = (image: unknown): { url: string; publicId: string } => {
  if (image === undefined || image === null || image === '') {
    return { url: '', publicId: '' };
  }
  if (typeof image === 'string') {
    const trimmed = image.trim();
    if (trimmed.startsWith('data:')) {
      throw new AppError('Base64 image data is not allowed. Please upload the image file.', 400);
    }
    return { url: trimmed, publicId: '' };
  }
  if (typeof image === 'object') {
    const obj = image as { url?: unknown; publicId?: unknown };
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    const publicId = typeof obj.publicId === 'string' ? obj.publicId.trim() : '';
    if (url.startsWith('data:')) {
      throw new AppError('Base64 image data is not allowed. Please upload the image file.', 400);
    }
    return { url, publicId };
  }
  throw new AppError('Invalid image format.', 400);
};

// ═════════════════════════════════════════════════════════════════════════════
// PUBLIC ENDPOINTS
// ═════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/categories
 * Returns active categories sorted by sortOrder, name.
 */
export const getCategories = asyncHandler(async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const raw = await Category.find({
    $or: [{ active: true }, { active: { $exists: false }, status: 'active' }],
  })
    .sort({ sortOrder: 1, name: 1 })
    .lean();

  const categories = raw.map(normalizeCategoryDoc);
  res.json({ success: true, categories });
});

/**
 * GET /api/categories/tree
 * Returns active categories nested as a hierarchy tree.
 */
export const getCategoryTree = asyncHandler(async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const raw = await Category.find({
    $or: [{ active: true }, { active: { $exists: false }, status: 'active' }],
  })
    .sort({ sortOrder: 1, name: 1 })
    .lean();

  const flat = raw.map(normalizeCategoryDoc);
  const tree = buildCategoryTree(flat);
  res.json({ success: true, tree, categories: flat });
});

/**
 * GET /api/categories/resolve?path=cctv-camera/cp-plus/cp-plus-cameras
 * Resolves a nested slug path to the target category, breadcrumbs, and children.
 */
export const resolveCategoryPath = asyncHandler(async (req: Request, res: Response) => {
  const rawPath = String(req.query.path || '').trim();
  const segments = rawPath.split('/').map((s) => s.trim()).filter(Boolean);

  const raw = await Category.find({
    $or: [{ active: true }, { active: { $exists: false }, status: 'active' }],
  })
    .sort({ sortOrder: 1, name: 1 })
    .lean();

  const allActive = raw.map(normalizeCategoryDoc);
  const tree = buildCategoryTree(allActive);

  if (segments.length === 0) {
    res.json({
      success: true,
      category: null,
      breadcrumbs: [],
      children: tree,
      tree,
    });
    return;
  }

  const targetSlug = segments[segments.length - 1].toLowerCase();
  const target = allActive.find((c) => c.slug.toLowerCase() === targetSlug);
  if (!target) {
    throw new AppError('Category not found.', 404);
  }

  const breadcrumbs = getAncestorsFromList(allActive, target._id);
  const children = allActive
    .filter((c) => c.parentId === target._id)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  res.json({
    success: true,
    category: target,
    breadcrumbs,
    children,
    tree,
  });
});

/**
 * GET /api/categories/slug/:slug
 */
export const getCategoryBySlug = asyncHandler(async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const raw = await Category.find({
    $or: [{ active: true }, { active: { $exists: false }, status: 'active' }],
  })
    .sort({ sortOrder: 1, name: 1 })
    .lean();

  const allActive = raw.map(normalizeCategoryDoc);
  const category = allActive.find((c) => c.slug.toLowerCase() === slug);
  if (!category) throw new AppError('Category not found.', 404);

  const breadcrumbs = getAncestorsFromList(allActive, category._id);
  const children = allActive
    .filter((c) => c.parentId === category._id)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  res.json({ success: true, category, breadcrumbs, children });
});

/**
 * GET /api/categories/:id
 */
export const getCategoryById = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError('Invalid category ID.', 400);
  }

  const raw = await Category.find().sort({ sortOrder: 1, name: 1 }).lean();
  const all = raw.map(normalizeCategoryDoc);
  const category = all.find((c) => c._id === id);
  if (!category) throw new AppError('Category not found.', 404);

  const breadcrumbs = getAncestorsFromList(all, category._id);
  const children = all.filter((c) => c.parentId === category._id);

  res.json({ success: true, category, breadcrumbs, children });
});

// ═════════════════════════════════════════════════════════════════════════════
// ADMIN ENDPOINTS
// ═════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/admin/categories
 * Returns all categories (active & inactive) with product counts and nested tree.
 */
export const adminGetCategories = asyncHandler(async (_req: Request, res: Response) => {
  const [rawCategories, productCountsAgg] = await Promise.all([
    Category.find().sort({ sortOrder: 1, name: 1 }).lean(),
    Product.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $group: {
          _id: { $ifNull: ['$categoryId', '$category'] },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const countMap = new Map<string, number>();
  for (const row of productCountsAgg) {
    if (row._id) countMap.set(String(row._id), row.count);
  }

  const categories = rawCategories.map((doc) => {
    const normalized = normalizeCategoryDoc(doc);
    normalized.productCount = countMap.get(normalized._id) || 0;
    return normalized;
  });

  // Build admin tree (keep all categories including inactive, attach orphans to root if parent missing)
  const map = new Map<string, NormalizedCategory>();
  const roots: NormalizedCategory[] = [];
  for (const item of categories) {
    map.set(item._id, { ...item, children: [] });
  }
  for (const item of categories) {
    const node = map.get(item._id)!;
    if (item.parentId && map.has(item.parentId)) {
      map.get(item.parentId)!.children!.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (nodes: NormalizedCategory[]) => {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    for (const n of nodes) {
      if (n.children?.length) sortRecursive(n.children);
    }
  };
  sortRecursive(roots);

  res.json({ success: true, categories, tree: roots });
});

/**
 * POST /api/admin/categories
 */
export const adminCreateCategory = asyncHandler(async (req: Request, res: Response) => {
  const name = String(req.body.name || '').trim();
  if (!name) throw new AppError('Category name is required.', 400);
  if (name.length > 100) throw new AppError('Category name must be 100 characters or fewer.', 400);

  let parentId: mongoose.Types.ObjectId | null = null;
  let parentSlug: string | undefined;

  const rawParentId = req.body.parentId ?? req.body.parentCategory ?? null;
  if (rawParentId) {
    if (!mongoose.isValidObjectId(rawParentId)) {
      throw new AppError('Invalid parent category ID.', 400);
    }
    const parentDoc = await Category.findById(rawParentId).lean();
    if (!parentDoc) {
      throw new AppError('Selected parent category does not exist.', 404);
    }
    parentId = new mongoose.Types.ObjectId(String(rawParentId));
    parentSlug = parentDoc.slug;
  }

  let slug: string;
  if (req.body.slug && String(req.body.slug).trim()) {
    const requestedSlug = slugifyText(String(req.body.slug));
    const exists = await Category.exists({ slug: requestedSlug });
    if (exists) {
      throw new AppError(`Slug "${requestedSlug}" is already in use. Please choose another.`, 400);
    }
    slug = requestedSlug;
  } else {
    slug = await generateUniqueSlug(name, undefined, parentSlug);
  }

  const image = validateImageInput(req.body.image);
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';

  let sortOrder: number;
  if (req.body.sortOrder !== undefined && req.body.sortOrder !== '' && req.body.sortOrder !== null) {
    sortOrder = Number(req.body.sortOrder);
    if (isNaN(sortOrder) || sortOrder < 0) {
      throw new AppError('Sort order must be a valid non-negative number.', 400);
    }
  } else {
    const lastSibling = await Category.findOne({ parentId }).sort({ sortOrder: -1 }).lean();
    sortOrder = lastSibling && typeof lastSibling.sortOrder === 'number' ? lastSibling.sortOrder + 1 : 1;
  }

  const active =
    req.body.active !== undefined
      ? Boolean(req.body.active)
      : req.body.status !== undefined
      ? req.body.status !== 'inactive'
      : true;

  const created = await Category.create({
    name,
    slug,
    parentId,
    image,
    description,
    sortOrder,
    active,
    status: active ? 'active' : 'inactive',
    seoTitle: req.body.seoTitle,
    seoDescription: req.body.seoDescription,
  });

  res.status(201).json({ success: true, category: created.toJSON() });
});

/**
 * PUT /api/admin/categories/:id
 */
export const adminUpdateCategory = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError('Invalid category ID.', 400);
  }

  const existing = await Category.findById(id);
  if (!existing) throw new AppError('Category not found.', 404);

  const oldImage = normalizeCategoryImage(existing.image);

  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) throw new AppError('Category name is required.', 400);

  let slug = existing.slug;
  if (req.body.slug !== undefined && String(req.body.slug).trim() !== existing.slug) {
    const candidate = slugifyText(String(req.body.slug));
    if (!candidate) throw new AppError('Slug cannot be empty.', 400);
    const conflict = await Category.exists({ slug: candidate, _id: { $ne: id } });
    if (conflict) throw new AppError(`Slug "${candidate}" is already in use.`, 400);
    slug = candidate;
  }

  let parentId = existing.parentId;
  if (req.body.parentId !== undefined) {
    const rawParentId = req.body.parentId;
    if (!rawParentId) {
      parentId = null;
    } else {
      if (!mongoose.isValidObjectId(rawParentId)) {
        throw new AppError('Invalid parent category ID.', 400);
      }
      if (String(rawParentId) === id) {
        throw new AppError('A category cannot be its own parent.', 400);
      }
      const allCats = await Category.find().select('_id parentId').lean();
      const descendants = getDescendantIdsFromList(allCats, id);
      if (descendants.has(String(rawParentId))) {
        throw new AppError('Cannot move a category under one of its own subcategories.', 400);
      }
      const parentExists = allCats.some((c) => String(c._id) === String(rawParentId));
      if (!parentExists) {
        throw new AppError('Target parent category does not exist.', 404);
      }
      parentId = new mongoose.Types.ObjectId(String(rawParentId));
    }
  }

  const nextImage =
    req.body.image !== undefined ? validateImageInput(req.body.image) : oldImage;

  let sortOrder = existing.sortOrder;
  if (req.body.sortOrder !== undefined && req.body.sortOrder !== '') {
    const parsed = Number(req.body.sortOrder);
    if (isNaN(parsed) || parsed < 0) {
      throw new AppError('Sort order must be a valid non-negative number.', 400);
    }
    sortOrder = parsed;
  }

  const active =
    req.body.active !== undefined
      ? Boolean(req.body.active)
      : req.body.status !== undefined
      ? req.body.status !== 'inactive'
      : existing.active !== undefined
      ? existing.active
      : existing.status !== 'inactive';

  existing.name = name;
  existing.slug = slug;
  existing.parentId = parentId;
  existing.image = nextImage;
  if (req.body.description !== undefined) {
    existing.description = String(req.body.description || '').trim();
  }
  existing.sortOrder = sortOrder;
  existing.active = active;
  existing.status = active ? 'active' : 'inactive';
  if (req.body.seoTitle !== undefined) existing.seoTitle = req.body.seoTitle;
  if (req.body.seoDescription !== undefined) existing.seoDescription = req.body.seoDescription;

  await existing.save();

  // Clean up old R2 image if replaced or removed and not referenced elsewhere
  const oldRef = oldImage.publicId || oldImage.url;
  const newRef = nextImage.publicId || nextImage.url;
  if (oldRef && oldRef !== newRef) {
    deleteAssetIfUnused(oldRef).catch((err) =>
      console.error('[Category Update] Failed to delete old R2 image:', err)
    );
  }

  res.json({ success: true, category: existing.toJSON() });
});

/**
 * PATCH /api/admin/categories/:id/status
 */
export const adminToggleCategoryStatus = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid category ID.', 400);

  const category = await Category.findById(id);
  if (!category) throw new AppError('Category not found.', 404);

  const nextActive =
    req.body.active !== undefined
      ? Boolean(req.body.active)
      : req.body.status !== undefined
      ? req.body.status !== 'inactive'
      : !category.active;

  category.active = nextActive;
  category.status = nextActive ? 'active' : 'inactive';
  await category.save();

  res.json({ success: true, category: category.toJSON() });
});

/**
 * PATCH /api/admin/categories/:id/order
 * Supports { direction: 'up' | 'down' } or { sortOrder: number }
 */
export const adminReorderCategory = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid category ID.', 400);

  const target = await Category.findById(id);
  if (!target) throw new AppError('Category not found.', 404);

  const { direction, sortOrder } = req.body;

  if (sortOrder !== undefined) {
    const parsed = Number(sortOrder);
    if (isNaN(parsed) || parsed < 0) throw new AppError('Invalid sort order.', 400);
    target.sortOrder = parsed;
    await target.save();
    res.json({ success: true, category: target.toJSON() });
    return;
  }

  if (direction !== 'up' && direction !== 'down') {
    throw new AppError('Direction must be "up" or "down", or provide sortOrder.', 400);
  }

  const siblings = await Category.find({ parentId: target.parentId ?? null })
    .sort({ sortOrder: 1, name: 1 })
    .exec();

  // Normalize sibling sort orders sequentially first so swaps always work cleanly
  const idx = siblings.findIndex((s) => String(s._id) === id);
  if (idx === -1) throw new AppError('Category not found among siblings.', 404);

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx >= 0 && swapIdx < siblings.length) {
    const [moved] = siblings.splice(idx, 1);
    siblings.splice(swapIdx, 0, moved);

    await Promise.all(
      siblings.map((sib, i) => {
        sib.sortOrder = i + 1;
        return sib.save();
      })
    );
  }

  res.json({ success: true, message: 'Category order updated.' });
});

/**
 * PATCH /api/admin/categories/:id/move
 * Moves a category to a new parentId (null for root), preventing cycles.
 */
export const adminMoveCategory = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid category ID.', 400);

  const target = await Category.findById(id);
  if (!target) throw new AppError('Category not found.', 404);

  const rawParentId = req.body.parentId ?? null;
  let newParentId: mongoose.Types.ObjectId | null = null;

  if (rawParentId) {
    if (!mongoose.isValidObjectId(rawParentId)) {
      throw new AppError('Invalid target parent category ID.', 400);
    }
    if (String(rawParentId) === id) {
      throw new AppError('A category cannot be moved inside itself.', 400);
    }
    const allCats = await Category.find().select('_id parentId').lean();
    const descendants = getDescendantIdsFromList(allCats, id);
    if (descendants.has(String(rawParentId))) {
      throw new AppError('Cannot move a category into one of its descendants.', 400);
    }
    const parentExists = allCats.some((c) => String(c._id) === String(rawParentId));
    if (!parentExists) {
      throw new AppError('Target parent category does not exist.', 404);
    }
    newParentId = new mongoose.Types.ObjectId(String(rawParentId));
  }

  const lastSibling = await Category.findOne({ parentId: newParentId }).sort({ sortOrder: -1 }).lean();
  target.parentId = newParentId;
  target.sortOrder = lastSibling && typeof lastSibling.sortOrder === 'number' ? lastSibling.sortOrder + 1 : 1;
  await target.save();

  res.json({ success: true, category: target.toJSON() });
});

/**
 * DELETE /api/admin/categories/:id
 * Safe deletion preventing orphaned products or categories.
 */
export const adminDeleteCategory = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid category ID.', 400);

  const category = await Category.findById(id);
  if (!category) throw new AppError('Category not found.', 404);

  const moveProductsTo = String(req.body?.moveProductsTo || req.query.moveProductsTo || '').trim();
  const childrenAction = String(
    req.body?.childrenAction || req.query.childrenAction || ''
  ).trim() as '' | 'cancel' | 'delete_only' | 'delete_all' | 'move_children';
  const moveChildrenTo = String(req.body?.moveChildrenTo || req.query.moveChildrenTo || '').trim();

  if (childrenAction === 'cancel') {
    res.json({ success: false, message: 'Deletion cancelled.' });
    return;
  }

  const allCats = await Category.find().lean();
  const directChildren = allCats.filter((c) => String(c.parentId || '') === id);
  const descendantIds = getDescendantIdsFromList(allCats, id);

  // Determine which category IDs are being deleted
  const categoriesToDeleteIds =
    childrenAction === 'delete_all' ? Array.from(descendantIds) : [id];

  // Check if children exist and no strategy chosen
  if (directChildren.length > 0 && !childrenAction) {
    const directProductCount = await Product.countDocuments({
      isDeleted: { $ne: true },
      $or: [{ categoryId: id }, { category: id }],
    });
    res.status(409).json({
      success: false,
      code: 'CATEGORY_HAS_CHILDREN',
      message: `This category contains ${directChildren.length} child ${directChildren.length === 1 ? 'category' : 'categories'}.`,
      childCount: directChildren.length,
      productCount: directProductCount,
    });
    return;
  }

  // Count products inside categories being deleted
  const affectedObjectIds = categoriesToDeleteIds.map((cid) => new mongoose.Types.ObjectId(cid));
  const productCount = await Product.countDocuments({
    isDeleted: { $ne: true },
    $or: [{ categoryId: { $in: affectedObjectIds } }, { category: { $in: affectedObjectIds } }],
  });

  if (productCount > 0 && !moveProductsTo) {
    res.status(409).json({
      success: false,
      code: 'CATEGORY_HAS_PRODUCTS',
      message: `This category contains ${productCount} product${productCount === 1 ? '' : 's'}. Please move the products to another category before deleting.`,
      productCount,
      childCount: directChildren.length,
    });
    return;
  }

  // Reassign products if requested
  if (moveProductsTo) {
    if (!mongoose.isValidObjectId(moveProductsTo)) {
      throw new AppError('Invalid target category for moving products.', 400);
    }
    if (categoriesToDeleteIds.includes(moveProductsTo)) {
      throw new AppError('Cannot move products to a category that is being deleted.', 400);
    }
    const destCat = await Category.findById(moveProductsTo).lean();
    if (!destCat) {
      throw new AppError('Target category for moving products does not exist.', 404);
    }

    await Product.updateMany(
      {
        $or: [{ categoryId: { $in: affectedObjectIds } }, { category: { $in: affectedObjectIds } }],
      },
      {
        $set: { categoryId: new mongoose.Types.ObjectId(moveProductsTo) },
        $unset: { category: '', subcategory: '' },
      }
    );
  }

  // Handle direct children if deleting only this category or moving children
  if (directChildren.length > 0 && childrenAction !== 'delete_all') {
    let targetParentForChildren: mongoose.Types.ObjectId | null = category.parentId || null;

    if (childrenAction === 'move_children') {
      if (moveChildrenTo) {
        if (!mongoose.isValidObjectId(moveChildrenTo)) {
          throw new AppError('Invalid target parent for moving child categories.', 400);
        }
        if (descendantIds.has(moveChildrenTo)) {
          throw new AppError('Cannot move child categories into the deleted category or its descendants.', 400);
        }
        const targetParentExists = await Category.exists({ _id: moveChildrenTo });
        if (!targetParentExists) {
          throw new AppError('Target parent category does not exist.', 404);
        }
        targetParentForChildren = new mongoose.Types.ObjectId(moveChildrenTo);
      } else {
        targetParentForChildren = null; // Root
      }
    }

    await Category.updateMany(
      { parentId: category._id },
      { $set: { parentId: targetParentForChildren } }
    );
  }

  // Collect images for R2 cleanup before deletion
  const catsToDeleteDocs = allCats.filter((c) => categoriesToDeleteIds.includes(String(c._id)));
  const imageRefs = catsToDeleteDocs
    .map((c) => {
      const norm = normalizeCategoryImage(c.image);
      return norm.publicId || norm.url;
    })
    .filter(Boolean);

  await Category.deleteMany({ _id: { $in: affectedObjectIds } });

  if (imageRefs.length > 0) {
    deleteAssetsIfUnused(imageRefs).catch((err) =>
      console.error('[Delete Category] Failed to clean up R2 images:', err)
    );
  }

  res.json({
    success: true,
    message:
      categoriesToDeleteIds.length > 1
        ? `Deleted category and ${categoriesToDeleteIds.length - 1} child categories.`
        : 'Category deleted successfully.',
  });
});
