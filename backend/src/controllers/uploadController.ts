import multer from 'multer';
import path from 'path';
import { Response } from 'express';
import { asyncHandler, AppError } from '../middleware/errorMiddleware';
import { AuthRequest } from '../middleware/auth';
import ImageAsset from '../models/ImageAsset';
import { escapeRegex } from '../utils/security';
import {
  createSignedUploadParams,
  isCloudinaryConfigured,
} from '../services/cloudinaryService';
import {
  processImageBuffer,
  findOrCreateAsset,
  deleteAssetIfUnused,
} from '../services/imageAssetService';

// ── Storage Config (Memory Storage for Sharp processing) ──────────────────────

const storage = multer.memoryStorage();

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.avif'];
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

const fileFilter = (_req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_EXTENSIONS.includes(ext) && ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new AppError('Only JPG, PNG, WebP, and AVIF image formats are allowed.', 400));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file limit
});

// ── Upload Images Endpoint (Admin-Only, SHA-256 Deduplicated) ─────────────────

export const uploadProductImages = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!req.files || (req.files as Express.Multer.File[]).length === 0) {
    throw new AppError('No images uploaded.', 400);
  }

  const files = req.files as Express.Multer.File[];
  const urls: string[] = [];
  const keys: string[] = [];
  const assets: Array<{
    url: string;
    publicId: string;
    hash: string;
    width?: number;
    height?: number;
    size?: number;
    reused: boolean;
  }> = [];
  let reusedCount = 0;

  // Folder routing: products (default), categories, banners, or cms
  const requestedFolder = String(req.body?.folder || '').toLowerCase();
  const maxDimension = requestedFolder === 'categories' ? 1200 : 1600;
  const uploadedBy = req.user?._id?.toString() || 'admin';

  for (const file of files) {
    // 1. Validate & optimize to WebP via Sharp
    const processed = await processImageBuffer(file.buffer, {
      maxDimension,
      originalName: file.originalname,
    });

    // 2. Hash processed WebP buffer & reuse existing Cloudinary asset or upload once
    const result = await findOrCreateAsset(processed, {
      uploadedBy,
      originalName: file.originalname,
    });

    if (result.reused) reusedCount++;

    urls.push(result.asset.url);
    keys.push(result.asset.publicId);
    assets.push({
      url: result.asset.url,
      publicId: result.asset.publicId,
      hash: result.asset.hash,
      width: result.asset.width,
      height: result.asset.height,
      size: result.asset.size,
      reused: result.reused,
    });
  }

  res.status(201).json({
    success: true,
    count: urls.length,
    urls,
    keys,
    assets,
    reusedCount,
    reused: reusedCount > 0 && reusedCount === urls.length,
    storage: isCloudinaryConfigured() ? 'cloudinary' : 'local-fallback',
  });
});

// ── List Image Assets (Admin/Staff Paginated Asset Library) ───────────────────

export const listImageAssets = asyncHandler(async (req: AuthRequest, res: Response) => {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(60, Math.max(1, parseInt(String(req.query.limit || '30'), 10) || 30));
  const skip = (page - 1) * limit;
  const q = String(req.query.q || '').trim();

  const query: Record<string, any> = {};
  if (q) {
    const safeQ = escapeRegex(q);
    query.$or = [
      { publicId: { $regex: safeQ, $options: 'i' } },
      { url: { $regex: safeQ, $options: 'i' } },
      { hash: { $regex: safeQ, $options: 'i' } },
    ];
  }

  const [assets, total] = await Promise.all([
    ImageAsset.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ImageAsset.countDocuments(query),
  ]);

  res.json({
    success: true,
    assets,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

// ── Signed Upload Params Endpoint (Admin-Only for direct browser-to-Cloudinary) ─

export const getPresignedUploadUrl = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!isCloudinaryConfigured()) {
    throw new AppError('Cloudinary is not configured in backend environment.', 503);
  }

  const { filename, folder = 'products' } = req.body || {};
  const baseName = filename ? path.parse(String(filename)).name : undefined;
  const signed = createSignedUploadParams({
    folder,
    publicId: baseName ? `${baseName}-${Date.now()}` : undefined,
  });

  res.json({
    success: true,
    uploadUrl: signed.uploadUrl,
    key: signed.publicId,
    publicId: signed.publicId,
    cloudName: signed.cloudName,
    apiKey: signed.apiKey,
    timestamp: signed.timestamp,
    signature: signed.signature,
    folder: signed.folder,
  });
});

// ── Delete Image Endpoint (Admin-Only, Shared-Asset Safe) ─────────────────────

export const deleteProductImage = asyncHandler(async (req: AuthRequest, res: Response) => {
  const filenameOrKey = req.params.filename || (req.query.key as string) || (req.body.key as string);

  if (!filenameOrKey) {
    throw new AppError('Image identifier is required.', 400);
  }

  const result = await deleteAssetIfUnused(filenameOrKey);

  res.json({
    success: true,
    message: result.retained
      ? 'Image is still referenced by another record and was retained in storage.'
      : 'Image deleted successfully.',
    deletedFromCloudinary: result.deletedFromCloudinary,
    deletedFromLocal: result.deletedFromLocal,
    retained: result.retained,
  });
});
