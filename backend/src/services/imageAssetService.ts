import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import ImageAsset, { IImageAsset } from '../models/ImageAsset';
import Product from '../models/Product';
import Category from '../models/Category';
import CMSConfig from '../models/CMSConfig';
import { AppError } from '../middleware/errorMiddleware';
import {
  deleteFromCloudinary,
  extractPublicIdFromUrl,
  getCloudinaryFolder,
  getCloudinaryUrl,
  isCloudinaryConfigured,
  isCloudinaryUrl,
  uploadBufferToCloudinary,
} from './cloudinaryService';

export interface ProcessedImageResult {
  buffer: Buffer;
  mimeType: string;
  width?: number;
  height?: number;
  size: number;
}

export interface FindOrCreateAssetResult {
  asset: {
    _id?: any;
    hash: string;
    url: string;
    publicId: string;
    mimeType: string;
    width?: number;
    height?: number;
    size?: number;
  };
  reused: boolean;
  storage: 'cloudinary' | 'local-fallback';
}

const LOCAL_UPLOADS_ROOT = path.join(__dirname, '../../uploads');
const MANAGED_FOLDERS = ['assets', 'products', 'categories', 'banners', 'cms', 'general'];

/**
 * Generates deterministic SHA-256 hash from processed image bytes
 */
export const computeImageHash = (buffer: Buffer): string => {
  return crypto.createHash('sha256').update(buffer).digest('hex');
};

/**
 * Validates, resizes, and converts an uploaded image buffer into optimized WebP
 */
export const processImageBuffer = async (
  rawBuffer: Buffer,
  options?: { maxDimension?: number; originalName?: string }
): Promise<ProcessedImageResult> => {
  const maxDimension = options?.maxDimension || 1600;
  const label = options?.originalName ? `"${options.originalName}"` : 'image';

  let metadata: any;
  try {
    metadata = await sharp(rawBuffer).metadata();
  } catch {
    throw new AppError(`Uploaded file ${label} is not a valid image.`, 400);
  }

  if (!metadata.format || !['jpeg', 'png', 'webp', 'avif'].includes(metadata.format)) {
    throw new AppError(`Unsupported image format for ${label}.`, 400);
  }

  const { data, info } = await sharp(rawBuffer)
    .resize(maxDimension, maxDimension, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 82, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    mimeType: 'image/webp',
    width: info.width,
    height: info.height,
    size: info.size || data.length,
  };
};

export const getAssetByHash = async (hash: string): Promise<IImageAsset | null> => {
  return ImageAsset.findOne({ hash }).lean() as unknown as Promise<IImageAsset | null>;
};

const saveLocalFallbackAsset = (relativePath: string, buffer: Buffer): string => {
  const safeRel = relativePath.replace(/^\/+/, '');
  const outputPath = path.join(LOCAL_UPLOADS_ROOT, safeRel);
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(outputPath, buffer);
  return `/uploads/${safeRel}`;
};

const removeLocalFallbackAsset = (refOrKey: string): boolean => {
  const cleanPublicId = extractPublicIdFromUrl(refOrKey);
  const candidates = new Set<string>();

  if (cleanPublicId) {
    candidates.add(path.join(LOCAL_UPLOADS_ROOT, cleanPublicId));
    candidates.add(path.join(LOCAL_UPLOADS_ROOT, `${cleanPublicId}.webp`));
  }
  const base = path.basename(refOrKey);
  if (base && base !== '.' && base !== '..') {
    for (const folder of MANAGED_FOLDERS) {
      candidates.add(path.join(LOCAL_UPLOADS_ROOT, folder, base));
    }
  }

  let removed = false;
  for (const filePath of candidates) {
    if (filePath.startsWith(LOCAL_UPLOADS_ROOT) && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        removed = true;
      } catch (err) {
        console.error(`[ImageAsset] Local cleanup failed for "${filePath}":`, err);
      }
    }
  }
  return removed;
};

/**
 * Checks whether a reference points to managed Cloudinary or local /uploads storage
 * (and not an external third-party URL like Unsplash).
 */
export const isManagedStorageRef = (ref: string): boolean => {
  if (!ref || typeof ref !== 'string') return false;
  const trimmed = ref.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) return true;
  if (isCloudinaryUrl(trimmed)) return true;

  if (/^https?:\/\//i.test(trimmed)) {
    return false;
  }

  const rootFolder = getCloudinaryFolder();
  if (rootFolder && trimmed.startsWith(`${rootFolder}/`)) return true;

  // Relative key (e.g. "assets/<hash>" or "products/...")
  return MANAGED_FOLDERS.some((f) => trimmed.startsWith(`${f}/`));
};

/**
 * Deduplicates by SHA-256 hash of processed WebP bytes.
 * Handles concurrent upload races via MongoDB unique index + deterministic Cloudinary public_id.
 */
export const findOrCreateAsset = async (
  processed: ProcessedImageResult,
  options?: { uploadedBy?: string; originalName?: string }
): Promise<FindOrCreateAssetResult> => {
  const hash = computeImageHash(processed.buffer);
  const cloudinaryEnabled = isCloudinaryConfigured();
  const storageMode: 'cloudinary' | 'local-fallback' = cloudinaryEnabled
    ? 'cloudinary'
    : 'local-fallback';

  // 1. Fast lookup by SHA-256 hash
  const existing = await ImageAsset.findOne({ hash }).lean();
  if (existing) {
    console.info(`[ImageAsset] Existing asset reused: ${existing.publicId} (hash: ${hash.slice(0, 12)})`);
    return {
      asset: existing,
      reused: true,
      storage: storageMode,
    };
  }

  // 2. Deterministic content-addressed key / public_id
  const deterministicBaseId = `assets/${hash}`;
  const deterministicLocalKey = `assets/${hash}.webp`;
  let uploadedUrl = '';
  let storedPublicId = deterministicLocalKey;

  if (cloudinaryEnabled) {
    try {
      const uploadResult = await uploadBufferToCloudinary({
        publicId: deterministicBaseId,
        buffer: processed.buffer,
        format: 'webp',
        tags: ['quick-solutions', 'deduped'],
        context: {
          sha256: hash,
          ...(options?.originalName
            ? { originalName: encodeURIComponent(options.originalName.slice(0, 50)) }
            : {}),
          ...(options?.uploadedBy ? { uploadedBy: options.uploadedBy } : {}),
        },
      });
      uploadedUrl = uploadResult.url;
      storedPublicId = uploadResult.publicId;
    } catch (err) {
      console.error(`[ImageAsset] Cloudinary upload failed for "${deterministicBaseId}":`, err);
      throw new AppError('Failed to upload image to Cloudinary. Please try again.', 502);
    }
  } else {
    console.warn(
      '[Upload] Warning: Cloudinary is not configured. Saving asset to local disk as fallback.'
    );
    uploadedUrl = saveLocalFallbackAsset(deterministicLocalKey, processed.buffer);
    storedPublicId = deterministicLocalKey;
  }

  // 3. Persist ImageAsset with duplicate-key race handling
  try {
    const created = await ImageAsset.create({
      hash,
      url: uploadedUrl,
      publicId: storedPublicId,
      mimeType: processed.mimeType,
      width: processed.width,
      height: processed.height,
      size: processed.size,
    });

    console.info(`[ImageAsset] New asset uploaded: ${created.publicId} (hash: ${hash.slice(0, 12)})`);
    return {
      asset: created.toObject(),
      reused: false,
      storage: storageMode,
    };
  } catch (err: any) {
    // Handle E11000 concurrent duplicate upload race condition
    if (err?.code === 11000) {
      const winner = await ImageAsset.findOne({ hash }).lean();
      if (winner) {
        if (winner.publicId !== storedPublicId) {
          if (cloudinaryEnabled) {
            deleteFromCloudinary(storedPublicId).catch((cleanupErr) =>
              console.error(`[ImageAsset] Cloudinary cleanup failed for "${storedPublicId}":`, cleanupErr)
            );
          } else {
            removeLocalFallbackAsset(storedPublicId);
          }
        }
        console.info(`[ImageAsset] Duplicate ImageAsset race resolved: ${winner.publicId}`);
        return {
          asset: winner,
          reused: true,
          storage: storageMode,
        };
      }
    }

    // Other DB error after upload -> attempt safe cleanup
    if (cloudinaryEnabled) {
      const cleanup = await deleteFromCloudinary(storedPublicId);
      if (!cleanup.success) {
        console.error(`[ImageAsset] Cloudinary cleanup failed for orphaned asset "${storedPublicId}"`);
      }
    } else {
      removeLocalFallbackAsset(storedPublicId);
    }

    console.error('[ImageAsset] Failed to persist ImageAsset metadata:', err);
    throw new AppError('Failed to save uploaded image metadata.', 500);
  }
};

const collectCandidateIdentifiers = async (
  refOrPublicId: string
): Promise<{
  candidates: string[];
  asset: IImageAsset | null;
  publicId: string | null;
}> => {
  const trimmed = refOrPublicId.trim();
  const extractedId = extractPublicIdFromUrl(trimmed);

  const lookupConditions: Array<Record<string, string>> = [{ url: trimmed }, { publicId: trimmed }];
  if (extractedId) {
    lookupConditions.push({ publicId: extractedId });
    lookupConditions.push({ publicId: `${extractedId}.webp` });
    if (isCloudinaryConfigured()) {
      lookupConditions.push({ url: getCloudinaryUrl(extractedId) });
    }
  }

  const asset = (await ImageAsset.findOne({ $or: lookupConditions }).lean()) as IImageAsset | null;

  const set = new Set<string>([trimmed]);
  if (extractedId) {
    set.add(extractedId);
    set.add(`${extractedId}.webp`);
    set.add(`/uploads/${extractedId}.webp`);
    set.add(`/uploads/${extractedId}`);
    if (isCloudinaryConfigured()) {
      set.add(getCloudinaryUrl(extractedId));
    }
  }
  if (asset) {
    set.add(asset.url);
    set.add(asset.publicId);
    set.add(`/uploads/${asset.publicId}`);
  }

  return {
    candidates: Array.from(set).filter(Boolean),
    asset,
    publicId: asset?.publicId || extractedId,
  };
};

/**
 * Checks whether an image URL or publicId is still referenced by any Product, Category, or CMSConfig.
 */
export const isAssetReferenced = async (publicIdOrUrl: string): Promise<boolean> => {
  if (!publicIdOrUrl || !publicIdOrUrl.trim()) return false;

  const { candidates } = await collectCandidateIdentifiers(publicIdOrUrl);
  if (candidates.length === 0) return false;

  const [productRef, categoryRef, cmsRef] = await Promise.all([
    Product.exists({
      $or: [{ images: { $in: candidates } }, { 'variants.images': { $in: candidates } }],
    }),
    Category.exists({
      $or: [
        { 'image.publicId': { $in: candidates } },
        { 'image.url': { $in: candidates } },
        { image: { $in: candidates } },
      ],
    }),
    CMSConfig.exists({
      $or: [
        { 'heroBanners.image': { $in: candidates } },
        { 'promoBanner.image': { $in: candidates } },
        { 'dealOfTheDay.image': { $in: candidates } },
      ],
    }),
  ]);

  return Boolean(productRef || categoryRef || cmsRef);
};

/**
 * Deletes a Cloudinary asset (and local fallback / ImageAsset record) ONLY if no entity references it.
 */
export const deleteAssetIfUnused = async (
  publicIdOrUrl: string
): Promise<{ deletedFromCloudinary: boolean; deletedFromLocal: boolean; retained: boolean }> => {
  if (!publicIdOrUrl || !publicIdOrUrl.trim()) {
    return { deletedFromCloudinary: false, deletedFromLocal: false, retained: false };
  }

  const { candidates, asset, publicId } = await collectCandidateIdentifiers(publicIdOrUrl);

  // Only manage objects belonging to Cloudinary / local uploads / ImageAsset registry
  if (!asset && !isManagedStorageRef(publicIdOrUrl)) {
    return { deletedFromCloudinary: false, deletedFromLocal: false, retained: false };
  }

  // Check if any Product, Category, or CMSConfig still uses this asset
  const referenced = await isAssetReferenced(publicIdOrUrl);
  if (referenced) {
    console.info(`[ImageAsset] Asset retained because still referenced: ${publicId || publicIdOrUrl}`);
    return { deletedFromCloudinary: false, deletedFromLocal: false, retained: true };
  }

  let deletedFromCloudinary = false;
  if (isCloudinaryConfigured() && (publicId || publicIdOrUrl)) {
    const cloudRes = await deleteFromCloudinary(publicId || publicIdOrUrl);
    deletedFromCloudinary = cloudRes.success;
    if (!cloudRes.success) {
      console.error(`[ImageAsset] Cloudinary cleanup failed for "${publicId || publicIdOrUrl}"`);
    }
  }

  const deletedFromLocal = removeLocalFallbackAsset(publicId || publicIdOrUrl);

  if (asset?._id) {
    await ImageAsset.deleteOne({ _id: asset._id });
  } else if (candidates.length > 0) {
    await ImageAsset.deleteMany({
      $or: [{ publicId: { $in: candidates } }, { url: { $in: candidates } }],
    });
  }

  console.info(`[ImageAsset] Asset deleted: ${publicId || publicIdOrUrl}`);
  return { deletedFromCloudinary, deletedFromLocal, retained: false };
};

/**
 * Safely processes a list of removed/deleted image references without breaking shared assets.
 */
export const deleteAssetsIfUnused = async (refs: string[]): Promise<void> => {
  const uniqueRefs = Array.from(new Set(refs.map((r) => (r || '').trim()).filter(Boolean)));
  for (const ref of uniqueRefs) {
    try {
      await deleteAssetIfUnused(ref);
    } catch (err) {
      console.error(`[ImageAsset] Safe cleanup error for "${ref}":`, err);
    }
  }
};
