import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Product from '../models/Product';
import Category from '../models/Category';
import CMSConfig from '../models/CMSConfig';
import { asyncHandler, AppError } from '../middleware/errorMiddleware';
import { AuthRequest } from '../middleware/auth';
import { escapeRegex } from '../utils/security';
import { deleteAssetsIfUnused } from '../services/imageAssetService';
import { applyActiveDealToProduct } from '../utils/dealUtils';
import {
  getAncestorsFromList,
  getDescendantIdsFromList,
  normalizeCategoryDoc,
} from './categoryController';

const resolveProductCategoryId = async (rawCatId: unknown): Promise<mongoose.Types.ObjectId> => {
  if (!rawCatId || !mongoose.isValidObjectId(String(rawCatId))) {
    throw new AppError('A valid categoryId is required.', 400);
  }
  const cat = await Category.findById(rawCatId).lean();
  if (!cat) {
    throw new AppError('Selected category does not exist.', 404);
  }
  const isActive = cat.active !== undefined ? Boolean(cat.active) : cat.status !== 'inactive';
  if (!isActive) {
    throw new AppError('Cannot assign a product to an inactive category.', 400);
  }
  return new mongoose.Types.ObjectId(String(rawCatId));
};

// ── List / Search (User-Facing & Admin) ─────────────────────────────────────

export const getProducts = asyncHandler(async (req: Request, res: Response) => {
  const {
    keyword,
    category,
    categoryId,
    includeDescendants = 'true',
    brand,
    minPrice,
    maxPrice,
    featured,
    bestSeller,
    status,
    page = '1',
    limit = '12',
    sort = '-createdAt',
    includeDeleted = 'false',
    raw = 'false',
  } = req.query as Record<string, string>;

  const query: Record<string, any> = {};

  if (includeDeleted !== 'true') query.isDeleted = false;
  if (keyword) query.$text = { $search: keyword };

  const catFilter = categoryId || category;
  if (catFilter) {
    const allActiveCats = await Category.find({
      $or: [{ active: true }, { active: { $exists: false }, status: 'active' }],
    })
      .select('_id slug parentId')
      .lean();

    const matchedCat = mongoose.isValidObjectId(catFilter)
      ? allActiveCats.find((c) => String(c._id) === catFilter)
      : allActiveCats.find((c) => c.slug.toLowerCase() === catFilter.toLowerCase());

    if (!matchedCat) {
      res.json({
        success: true,
        products: [],
        total: 0,
        pagination: { page: 1, limit: 12, total: 0, pages: 0 },
      });
      return;
    }

    const targetIds =
      includeDescendants === 'false'
        ? [matchedCat._id]
        : Array.from(getDescendantIdsFromList(allActiveCats, String(matchedCat._id))).map(
            (id) => new mongoose.Types.ObjectId(id)
          );

    query.$or = [{ categoryId: { $in: targetIds } }, { category: { $in: targetIds } }];
  }

  if (brand) query.brand = { $regex: escapeRegex(brand), $options: 'i' };
  if (featured === 'true') query.featured = true;
  if (bestSeller === 'true') query.bestSeller = true;
  if (status) query.status = status;
  else query.status = 'published'; // default to published for customers
  if (minPrice || maxPrice) {
    query.sellingPrice = {};
    if (minPrice) query.sellingPrice.$gte = Number(minPrice);
    if (maxPrice) query.sellingPrice.$lte = Number(maxPrice);
  }

  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit) || 12));
  const skip = (pageNum - 1) * limitNum;

  // Map user-friendly sort keys to MongoDB sort criteria
  const sortMap: Record<string, any> = {
    'newest': { createdAt: -1 },
    '-createdAt': { createdAt: -1 },
    'price-low-high': { sellingPrice: 1 },
    'price-high-low': { sellingPrice: -1 },
    'highest-rated': { averageRating: -1, numOfReviews: -1 },
    'best-selling': { bestSeller: -1, createdAt: -1 },
    'discount': { discount: -1 },
    'name-a-z': { name: 1 },
    'name-z-a': { name: -1 },
  };

  const sortCriteria = sortMap[sort] || (sort.startsWith('-') || sort.startsWith('+') ? sort : { createdAt: -1 });

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const nowMs = Date.now();
  const [products, total, cms] = await Promise.all([
    Product.find(query)
      .sort(sortCriteria)
      .skip(skip)
      .limit(limitNum)
      .populate('categoryId', 'name slug parentId'),
    Product.countDocuments(query),
    raw === 'true' ? Promise.resolve(null) : CMSConfig.findOne().select('dealOfTheDay').lean(),
  ]);

  const resolvedProducts =
    raw === 'true'
      ? products
      : products.map((p) => applyActiveDealToProduct(p, cms?.dealOfTheDay as any, nowMs));

  res.json({
    success: true,
    serverTime: nowMs,
    products: resolvedProducts,
    total,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum),
    },
  });
});

// ── Get Single Product ────────────────────────────────────────────────────────

export const getProductBySlug = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const nowMs = Date.now();
  const [product, cms] = await Promise.all([
    Product.findOne({ slug: req.params.slug, isDeleted: false }).populate(
      'categoryId',
      'name slug parentId'
    ),
    CMSConfig.findOne().select('dealOfTheDay').lean(),
  ]);
  if (!product) throw new AppError('Product not found.', 404);

  const catObj: any = product.categoryId || (product as any).get?.('category');
  const catId = catObj?._id ? String(catObj._id) : catObj ? String(catObj) : null;

  let categoryBreadcrumbs: Array<{ _id: string; name: string; slug: string }> = [];
  if (catId) {
    const allActiveCats = await Category.find({
      $or: [{ active: true }, { active: { $exists: false }, status: 'active' }],
    })
      .select('_id name slug parentId sortOrder active status')
      .lean();
    const normalized = allActiveCats.map(normalizeCategoryDoc);
    categoryBreadcrumbs = getAncestorsFromList(normalized, catId).map((c) => ({
      _id: c._id,
      name: c.name,
      slug: c.slug,
    }));
  }

  const relatedProducts = await Product.find({
    $or: [{ categoryId: catId }, { category: catId }],
    _id: { $ne: product._id },
    isDeleted: false,
    status: 'published',
  }).limit(4);

  const resolvedProduct = applyActiveDealToProduct(product, cms?.dealOfTheDay as any, nowMs);
  const resolvedRelated = relatedProducts.map((rp) =>
    applyActiveDealToProduct(rp, cms?.dealOfTheDay as any, nowMs)
  );

  res.json({
    success: true,
    serverTime: nowMs,
    product: resolvedProduct,
    relatedProducts: resolvedRelated,
    categoryBreadcrumbs,
  });
});

export const getProductById = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const nowMs = Date.now();
  const [product, cms] = await Promise.all([
    Product.findById(req.params.id).populate('categoryId', 'name slug parentId'),
    CMSConfig.findOne().select('dealOfTheDay').lean(),
  ]);
  if (!product) throw new AppError('Product not found.', 404);
  const resolvedProduct = applyActiveDealToProduct(product, cms?.dealOfTheDay as any, nowMs);
  res.json({ success: true, serverTime: nowMs, product: resolvedProduct });
});

// ── Validate Cart Prices & Stock Against Authoritative Backend ────────────────

export const validateCartItems = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const rawIds: unknown[] = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
  const validIds = rawIds
    .map((id) => String(id))
    .filter((id) => mongoose.isValidObjectId(id));

  const nowMs = Date.now();
  if (validIds.length === 0) {
    res.json({ success: true, serverTime: nowMs, products: [] });
    return;
  }

  const [products, cms] = await Promise.all([
    Product.find({
      _id: { $in: validIds },
      isDeleted: false,
      status: 'published',
    }).populate('categoryId', 'name slug parentId'),
    CMSConfig.findOne().select('dealOfTheDay shippingConfig').lean(),
  ]);

  const resolvedProducts = products.map((p) =>
    applyActiveDealToProduct(p, cms?.dealOfTheDay as any, nowMs)
  );

  res.json({
    success: true,
    serverTime: nowMs,
    products: resolvedProducts,
    shippingConfig: cms?.shippingConfig,
  });
});

// ── Search Suggestions ────────────────────────────────────────────────────────

export const searchSuggestions = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const q = (req.query.q as string) || '';
  if (q.length < 2) {
    res.json({ success: true, suggestions: [] });
    return;
  }

  const suggestions = await Product.find(
    { $text: { $search: q }, status: 'published', isDeleted: false },
    { score: { $meta: 'textScore' }, name: 1, slug: 1, images: 1, sellingPrice: 1, brand: 1 }
  )
    .sort({ score: { $meta: 'textScore' } })
    .limit(8);

  res.json({ success: true, suggestions });
});

// ── Admin: Create Product ─────────────────────────────────────────────────────

export const createProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const categoryId = await resolveProductCategoryId(req.body.categoryId || req.body.category);

  const slugBase = String(req.body.name || 'product')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const slug = req.body.slug ? String(req.body.slug).trim() : `${slugBase}-${Date.now()}`;
  const SKU = req.body.SKU ? String(req.body.SKU).trim() : `QS-${Date.now()}`;

  const { category: _legacyCat, subcategory: _legacySub, ...cleanBody } = req.body;
  const product = await Product.create({ ...cleanBody, categoryId, slug, SKU });
  res.status(201).json({ success: true, product });
});

// ── Admin: Update Product ─────────────────────────────────────────────────────

export const updateProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const product = await Product.findById(req.params.id);
  if (!product) throw new AppError('Product not found.', 404);

  const oldImages = [...(product.images || [])];

  // Protect slug and SKU from being changed arbitrarily
  const { slug, SKU, category: legacyCat, subcategory: _legacySub, categoryId: rawCatId, ...updateData } = req.body;

  if (rawCatId !== undefined || legacyCat !== undefined) {
    updateData.categoryId = await resolveProductCategoryId(rawCatId ?? legacyCat);
  }

  Object.assign(product, updateData);
  const updated = await product.save();

  // Safely clean up removed R2 images only if no other record references them
  if (req.body.images && Array.isArray(req.body.images)) {
    const newImageSet = new Set(product.images);
    const removedImages = oldImages.filter((img) => !newImageSet.has(img));
    if (removedImages.length > 0) {
      deleteAssetsIfUnused(removedImages).catch((err) =>
        console.error('[Product Update] Failed to clean up removed R2 images:', err)
      );
    }
  }

  res.json({ success: true, product: updated });
});

// ── Admin: Update Product Images ──────────────────────────────────────────────

export const updateProductImages = asyncHandler(async (req: AuthRequest, res: Response) => {
  const product = await Product.findById(req.params.id);
  if (!product) throw new AppError('Product not found.', 404);

  const { images, primaryIndex = 0 } = req.body;

  if (!Array.isArray(images) || images.length === 0) {
    throw new AppError('At least one image is required.', 400);
  }

  const oldImages = [...(product.images || [])];

  // Ensure primary image is first
  const sorted = [...images];
  if (primaryIndex > 0 && primaryIndex < sorted.length) {
    const [primary] = sorted.splice(primaryIndex, 1);
    sorted.unshift(primary);
  }

  product.images = sorted;
  await product.save();

  // Clean up removed R2 images safely after database save (only if unused elsewhere)
  const newImageSet = new Set(sorted);
  const removedImages = oldImages.filter((img) => !newImageSet.has(img));
  if (removedImages.length > 0) {
    deleteAssetsIfUnused(removedImages).catch((err) =>
      console.error('[Product Images Update] Failed to clean up removed R2 images:', err)
    );
  }

  res.json({ success: true, images: product.images });
});

// ── Admin: Soft & Permanent Delete ───────────────────────────────────────────

export const deleteProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const product = await Product.findById(req.params.id);
  if (!product) throw new AppError('Product not found.', 404);

  const isPermanent = req.query.permanent === 'true';

  if (isPermanent) {
    const imagesToDelete = [...(product.images || [])];
    await Product.findByIdAndDelete(req.params.id);

    if (imagesToDelete.length > 0) {
      deleteAssetsIfUnused(imagesToDelete).catch((err) =>
        console.error('[Product Delete] Failed to clean up R2 images:', err)
      );
    }

    res.json({ success: true, message: 'Product permanently deleted and images removed.' });
    return;
  }

  product.isDeleted = true;
  product.status = 'archived';
  await product.save();

  res.json({ success: true, message: 'Product archived successfully.' });
});

// ── Admin: Restore Soft-Deleted Product ───────────────────────────────────────

export const restoreProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const product = await Product.findById(req.params.id);
  if (!product) throw new AppError('Product not found.', 404);

  product.isDeleted = false;
  product.status = 'draft';
  await product.save();

  res.json({ success: true, message: 'Product restored. Remember to publish it.' });
});

// ── Admin: Bulk Update Warranty ───────────────────────────────────────────────

export const bulkUpdateCOD = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { isCODEnabled } = req.body;
  if (isCODEnabled === undefined) throw new AppError('isCODEnabled boolean is required.', 400);

  const query: any = { isDeleted: false };
  const result = await Product.updateMany(query, { isCODEnabled });

  res.json({
    success: true,
    message: `Cash on Delivery ${isCODEnabled ? 'enabled' : 'disabled'} for ${result.modifiedCount} products.`,
    modifiedCount: result.modifiedCount,
  });
});

const buildCategoryQueryFilter = async (categoryId?: string): Promise<Record<string, any> | null> => {
  if (!categoryId) return null;
  const allCats = await Category.find().select('_id parentId').lean();
  const ids = Array.from(getDescendantIdsFromList(allCats, String(categoryId))).map(
    (id) => new mongoose.Types.ObjectId(id)
  );
  return { $or: [{ categoryId: { $in: ids } }, { category: { $in: ids } }] };
};

export const bulkUpdateWarranty = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { categoryId, warrantyText } = req.body;
  if (!warrantyText) throw new AppError('Warranty text is required.', 400);

  const query: any = { isDeleted: false };
  const catFilter = await buildCategoryQueryFilter(categoryId);
  if (catFilter) Object.assign(query, catFilter);

  const result = await Product.updateMany(query, { warranty: warrantyText });

  res.json({
    success: true,
    message: `Warranty updated for ${result.modifiedCount} products.`,
    modifiedCount: result.modifiedCount
  });
});

// ── Admin: Bulk Update Dispatch / Delivery Duration ───────────────────────────

export const bulkUpdateShipping = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { categoryId } = req.body;
  const shippingText = String(req.body.shippingText || '').trim();

  if (!shippingText) throw new AppError('Dispatch/delivery text is required.', 400);
  if (shippingText.length > 120) throw new AppError('Text must be 120 characters or fewer.', 400);

  const query: any = { isDeleted: false };
  const catFilter = await buildCategoryQueryFilter(categoryId);
  if (catFilter) Object.assign(query, catFilter);

  const result = await Product.updateMany(query, { shippingInformation: shippingText });

  res.json({
    success: true,
    message: `Dispatch time updated for ${result.modifiedCount} products.`,
    modifiedCount: result.modifiedCount,
  });
});

// ── Admin: Bulk Update Delivery Charges / Free Shipping ────────────────────────

export const bulkUpdateDeliveryCharge = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { categoryId, deliveryCharge } = req.body;
  const charge = Number(deliveryCharge);

  if (isNaN(charge) || charge < 0) {
    throw new AppError('Valid delivery charge (greater than or equal to 0) is required.', 400);
  }

  const query: any = { isDeleted: false };
  const catFilter = await buildCategoryQueryFilter(categoryId);
  if (catFilter) Object.assign(query, catFilter);

  const result = await Product.updateMany(query, { deliveryCharge: charge });

  res.json({
    success: true,
    message: charge === 0 
      ? `Free Delivery (₹0 charge) enabled for ${result.modifiedCount} products.`
      : `Delivery charge set to ₹${charge} for ${result.modifiedCount} products.`,
    modifiedCount: result.modifiedCount,
  });
});