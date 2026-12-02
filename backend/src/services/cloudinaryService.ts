import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import crypto from 'crypto';

export interface CloudinaryConfigState {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  cloudinaryUrl: string;
  folder: string;
  isConfigured: boolean;
}

const getCloudinaryConfig = (): CloudinaryConfigState => {
  const cloudinaryUrl = (process.env.CLOUDINARY_URL || '').trim();
  let cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  let apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  let apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  const folder = (process.env.CLOUDINARY_FOLDER || 'quick-solutions').trim().replace(/^\/+|\/+$/g, '');

  if (cloudinaryUrl && (!cloudName || !apiKey || !apiSecret)) {
    try {
      const parsed = new URL(cloudinaryUrl);
      if (parsed.protocol === 'cloudinary:') {
        apiKey = apiKey || decodeURIComponent(parsed.username || '');
        apiSecret = apiSecret || decodeURIComponent(parsed.password || '');
        cloudName = cloudName || parsed.hostname || '';
      }
    } catch {
      // Invalid CLOUDINARY_URL; handled by isConfigured=false
    }
  }

  const isConfigured = Boolean(cloudName && apiKey && apiSecret);
  return {
    cloudName,
    apiKey,
    apiSecret,
    cloudinaryUrl,
    folder,
    isConfigured,
  };
};

let lastConfiguredSignature = '';

export const isCloudinaryConfigured = (): boolean => {
  return getCloudinaryConfig().isConfigured;
};

export const getCloudinaryCloudName = (): string => {
  return getCloudinaryConfig().cloudName;
};

export const getCloudinaryFolder = (): string => {
  return getCloudinaryConfig().folder;
};

export const getCloudinaryClient = () => {
  const cfg = getCloudinaryConfig();
  if (!cfg.isConfigured) {
    throw new Error(
      'Cloudinary is not configured. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET (or CLOUDINARY_URL) in backend .env'
    );
  }

  const signature = `${cfg.cloudName}:${cfg.apiKey}:${cfg.apiSecret}`;
  if (signature !== lastConfiguredSignature) {
    cloudinary.config({
      cloud_name: cfg.cloudName,
      api_key: cfg.apiKey,
      api_secret: cfg.apiSecret,
      secure: true,
    });
    lastConfiguredSignature = signature;
  }

  return cloudinary;
};

/**
 * Checks whether a URL points to Cloudinary CDN
 */
export const isCloudinaryUrl = (url: string): boolean => {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'res.cloudinary.com' || parsed.hostname.endsWith('.cloudinary.com');
  } catch {
    return false;
  }
};

/**
 * Generates a secure, non-guessable Cloudinary public_id (without extension)
 */
export const generateSecurePublicId = (options: {
  folder?: string;
  prefix?: string;
  entityId?: string;
}): string => {
  const allowedFolders = ['products', 'categories', 'banners', 'cms', 'general', 'assets'];
  const subFolder =
    options.folder && allowedFolders.includes(options.folder.toLowerCase())
      ? options.folder.toLowerCase()
      : 'products';

  const cleanPrefix =
    (options.prefix || 'img')
      .toString()
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'img';

  const entitySubfolder = options.entityId
    ? options.entityId.toString().trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36)
    : '';

  const uniqueId = crypto.randomBytes(8).toString('hex');
  const timestamp = Date.now();
  const baseName = `${cleanPrefix}-${timestamp}-${uniqueId}`;

  return entitySubfolder ? `${subFolder}/${entitySubfolder}/${baseName}` : `${subFolder}/${baseName}`;
};

/**
 * Extracts a Cloudinary public_id (or relative managed key) from a full URL or raw public_id.
 */
export const extractPublicIdFromUrl = (urlOrPublicId: string): string | null => {
  if (!urlOrPublicId || typeof urlOrPublicId !== 'string') return null;
  const trimmed = urlOrPublicId.trim();
  if (!trimmed) return null;

  if (!/^https?:\/\//i.test(trimmed)) {
    let clean = trimmed.replace(/^\/+/, '');
    if (clean.startsWith('uploads/')) clean = clean.replace(/^uploads\//, '');
    return clean.replace(/\.(webp|jpe?g|png|avif|gif)$/i, '') || null;
  }

  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.replace(/^\/+/, '');

    // Standard Cloudinary URL: /<cloud_name>/image/upload/(optional_transforms/)(v12345/)?<public_id>.<ext>
    if (isCloudinaryUrl(trimmed)) {
      const uploadMarker = '/upload/';
      const idx = pathname.indexOf(uploadMarker);
      if (idx !== -1) {
        let rest = pathname.slice(idx + uploadMarker.length);
        const parts = rest.split('/').filter(Boolean);
        // Strip leading transformation segments (contain commas or known prefixes like w_, h_, f_, q_, c_)
        while (parts.length > 1 && (parts[0].includes(',') || /^(w|h|c|f|q|dpr|e|l|g)_/.test(parts[0]))) {
          parts.shift();
        }
        // Strip version segment (v1700000000)
        if (parts.length > 1 && /^v\d+$/.test(parts[0])) {
          parts.shift();
        }
        rest = parts.join('/');
        return rest.replace(/\.(webp|jpe?g|png|avif|gif)$/i, '') || null;
      }
    }

    // Generic fallback for other URLs
    return pathname.replace(/\.(webp|jpe?g|png|avif|gif)$/i, '') || null;
  } catch {
    return null;
  }
};

/**
 * Builds the canonical HTTPS delivery URL for a Cloudinary public_id
 */
export const getCloudinaryUrl = (publicId: string, format = 'webp'): string => {
  const cleanId = publicId.replace(/^\/+/, '').replace(/\.(webp|jpe?g|png|avif|gif)$/i, '');
  const cloudName = getCloudinaryCloudName();
  if (!cloudName) return cleanId;
  return `https://res.cloudinary.com/${cloudName}/image/upload/${cleanId}.${format}`;
};

export interface UploadBufferOptions {
  publicId: string;
  buffer: Buffer;
  format?: string;
  tags?: string[];
  context?: Record<string, string>;
}

export interface CloudinaryUploadResult {
  publicId: string;
  url: string;
  size: number;
  width?: number;
  height?: number;
  format: string;
}

/**
 * Uploads an image buffer directly to Cloudinary via upload_stream
 */
export const uploadBufferToCloudinary = async (
  options: UploadBufferOptions
): Promise<CloudinaryUploadResult> => {
  const client = getCloudinaryClient();
  const rootFolder = getCloudinaryFolder();
  const cleanPublicId = options.publicId.replace(/^\/+/, '').replace(/\.(webp|jpe?g|png|avif|gif)$/i, '');
  const fullPublicId =
    rootFolder && !cleanPublicId.startsWith(`${rootFolder}/`)
      ? `${rootFolder}/${cleanPublicId}`
      : cleanPublicId;

  const result = await new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = client.uploader.upload_stream(
      {
        public_id: fullPublicId,
        resource_type: 'image',
        format: options.format || 'webp',
        overwrite: false,
        unique_filename: false,
        tags: options.tags,
        context: options.context,
      },
      (err, res) => {
        if (err || !res) {
          return reject(err || new Error('Empty response from Cloudinary upload'));
        }
        resolve(res);
      }
    );
    stream.end(options.buffer);
  });

  return {
    publicId: result.public_id,
    url: result.secure_url || result.url,
    size: result.bytes || options.buffer.length,
    width: result.width,
    height: result.height,
    format: result.format || options.format || 'webp',
  };
};

/**
 * Generates signed parameters for direct client-to-Cloudinary upload
 */
export const createSignedUploadParams = (params: {
  folder?: string;
  publicId?: string;
}): {
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  publicId: string;
  folder: string;
} => {
  const cfg = getCloudinaryConfig();
  const client = getCloudinaryClient();
  const timestamp = Math.round(Date.now() / 1000);
  const rootFolder = cfg.folder;
  const subFolder = (params.folder || 'products').replace(/^\/+|\/+$/g, '');
  const targetFolder = rootFolder ? `${rootFolder}/${subFolder}` : subFolder;
  const uniqueName = (
    params.publicId || `${subFolder}-${timestamp}-${crypto.randomBytes(8).toString('hex')}`
  )
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.(webp|jpe?g|png|avif|gif)$/i, '');

  const paramsToSign: Record<string, string | number> = {
    folder: targetFolder,
    public_id: uniqueName,
    timestamp,
  };

  const signature = client.utils.api_sign_request(paramsToSign, cfg.apiSecret);

  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`,
    cloudName: cfg.cloudName,
    apiKey: cfg.apiKey,
    timestamp,
    signature,
    publicId: `${targetFolder}/${uniqueName}`,
    folder: targetFolder,
  };
};

/**
 * Deletes an image from Cloudinary by public_id or full URL
 */
export const deleteFromCloudinary = async (
  publicIdOrUrl: string
): Promise<{ success: boolean; publicId: string | null }> => {
  const publicId = extractPublicIdFromUrl(publicIdOrUrl);
  if (!publicId) return { success: false, publicId: null };

  try {
    const client = getCloudinaryClient();
    const res = await client.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
    const ok = res?.result === 'ok' || res?.result === 'not found';
    return { success: ok, publicId };
  } catch (err) {
    console.error(`[Cloudinary] Failed to delete asset "${publicId}":`, err);
    return { success: false, publicId };
  }
};

/**
 * Deletes multiple images from Cloudinary safely
 */
export const deleteManyFromCloudinary = async (
  publicIdsOrUrls: string[]
): Promise<{ deleted: string[]; errors: string[] }> => {
  const uniqueIds = Array.from(
    new Set(
      publicIdsOrUrls
        .map((item) => extractPublicIdFromUrl(item))
        .filter((id): id is string => Boolean(id))
    )
  );

  const deleted: string[] = [];
  const errors: string[] = [];

  for (const id of uniqueIds) {
    const res = await deleteFromCloudinary(id);
    if (res.success) {
      deleted.push(id);
    } else {
      errors.push(id);
    }
  }

  return { deleted, errors };
};
