import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';
import path from 'path';

/**
 * Cloudflare R2 Storage Configuration
 */
const getR2Config = () => {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  const rawPublicUrl = (process.env.R2_PUBLIC_URL || '').trim();
  const publicUrl = rawPublicUrl.replace(/\/+$/, '');

  const isConfigured = Boolean(accountId && accessKeyId && secretAccessKey && bucketName);

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicUrl,
    isConfigured,
  };
};

let s3ClientInstance: S3Client | null = null;

export const getR2Client = (): S3Client => {
  if (s3ClientInstance) return s3ClientInstance;

  const config = getR2Config();
  if (!config.isConfigured) {
    throw new Error(
      'Cloudflare R2 is not configured. Please set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in backend .env'
    );
  }

  s3ClientInstance = new S3Client({
    region: 'auto',
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return s3ClientInstance;
};

export const isR2Configured = (): boolean => {
  return getR2Config().isConfigured;
};

export const getR2BucketName = (): string => {
  return getR2Config().bucketName;
};

export const getR2PublicUrl = (): string => {
  return getR2Config().publicUrl;
};

/**
 * Sanitizes and generates a secure, non-guessable R2 object key
 */
export const generateSecureObjectKey = (options: {
  folder?: string;
  prefix?: string;
  filename?: string;
  entityId?: string;
  extension?: string;
}): string => {
  const allowedFolders = ['products', 'categories', 'banners', 'cms', 'general'];
  const folder = options.folder && allowedFolders.includes(options.folder.toLowerCase())
    ? options.folder.toLowerCase()
    : 'products';

  const cleanPrefix = (options.prefix || 'img')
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
  const ext = (options.extension || 'webp').replace(/^\./, '').toLowerCase();

  const filename = `${cleanPrefix}-${timestamp}-${uniqueId}.${ext}`;

  if (entitySubfolder) {
    return `${folder}/${entitySubfolder}/${filename}`;
  }
  return `${folder}/${filename}`;
};

/**
 * Extracts the R2 key from a full R2 CDN URL or returns the key if already relative
 */
export const extractKeyFromUrl = (urlOrKey: string): string | null => {
  if (!urlOrKey) return null;
  const config = getR2Config();

  // If already a relative key without http(s)
  if (!/^https?:\/\//i.test(urlOrKey)) {
    // Strip leading slashes and any /uploads/ prefix if legacy
    let clean = urlOrKey.replace(/^\/+/, '');
    if (clean.startsWith('uploads/')) clean = clean.replace(/^uploads\//, '');
    return clean;
  }

  try {
    const parsed = new URL(urlOrKey);
    // If matching public URL domain or r2.dev domain
    if (config.publicUrl && urlOrKey.startsWith(config.publicUrl)) {
      return urlOrKey.slice(config.publicUrl.length).replace(/^\/+/, '');
    }
    // Fallback: strip pathname leading slash
    return parsed.pathname.replace(/^\/+/, '');
  } catch {
    return null;
  }
};

/**
 * Returns full public delivery URL for an R2 key
 */
export const getObjectUrl = (key: string): string => {
  const cleanKey = key.replace(/^\/+/, '');
  const publicUrl = getR2Config().publicUrl;
  if (publicUrl) {
    return `${publicUrl}/${cleanKey}`;
  }
  // Fallback if no public domain configured: use R2 direct endpoint URL format
  const config = getR2Config();
  return `https://${config.bucketName}.${config.accountId}.r2.cloudflarestorage.com/${cleanKey}`;
};

export interface UploadObjectOptions {
  key: string;
  buffer: Buffer;
  contentType?: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
}

export interface UploadResult {
  key: string;
  url: string;
  size: number;
  contentType: string;
  eTag?: string;
}

/**
 * Upload an object buffer directly to Cloudflare R2
 */
export const uploadObject = async (options: UploadObjectOptions): Promise<UploadResult> => {
  const client = getR2Client();
  const bucket = getR2BucketName();
  const contentType = options.contentType || 'image/webp';
  const cacheControl = options.cacheControl || 'public, max-age=31536000, immutable';

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: options.key,
    Body: options.buffer,
    ContentType: contentType,
    CacheControl: cacheControl,
    Metadata: options.metadata,
  });

  const response = await client.send(command);
  const url = getObjectUrl(options.key);

  return {
    key: options.key,
    url,
    size: options.buffer.length,
    contentType,
    eTag: response.ETag,
  };
};

/**
 * Creates a presigned PUT URL for client-direct upload to R2
 */
export const createPresignedUploadUrl = async (params: {
  key: string;
  contentType?: string;
  expiresInSeconds?: number;
}): Promise<{ uploadUrl: string; key: string; publicUrl: string }> => {
  const client = getR2Client();
  const bucket = getR2BucketName();
  const contentType = params.contentType || 'image/webp';
  const expiresIn = params.expiresInSeconds || 900; // 15 mins default

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: params.key,
    ContentType: contentType,
    CacheControl: 'public, max-age=31536000, immutable',
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn });
  const publicUrl = getObjectUrl(params.key);

  return {
    uploadUrl,
    key: params.key,
    publicUrl,
  };
};

/**
 * Checks if an object exists in Cloudflare R2
 */
export const objectExists = async (keyOrUrl: string): Promise<boolean> => {
  const key = extractKeyFromUrl(keyOrUrl);
  if (!key) return false;

  try {
    const client = getR2Client();
    const bucket = getR2BucketName();
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (err: any) {
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
      return false;
    }
    throw err;
  }
};

/**
 * Downloads an object buffer from Cloudflare R2
 */
export const getObjectBuffer = async (keyOrUrl: string): Promise<Buffer | null> => {
  const key = extractKeyFromUrl(keyOrUrl);
  if (!key) return null;

  try {
    const client = getR2Client();
    const bucket = getR2BucketName();
    const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!response.Body) return null;

    const chunks: Uint8Array[] = [];
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch (err: any) {
    if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) {
      return null;
    }
    throw err;
  }
};

/**
 * Deletes a single object from Cloudflare R2
 */
export const deleteObject = async (keyOrUrl: string): Promise<{ success: boolean; key: string | null }> => {
  const key = extractKeyFromUrl(keyOrUrl);
  if (!key) return { success: false, key: null };

  try {
    const client = getR2Client();
    const bucket = getR2BucketName();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    return { success: true, key };
  } catch (err) {
    console.error(`[R2] Failed to delete object "${key}":`, err);
    return { success: false, key };
  }
};

/**
 * Deletes multiple objects from Cloudflare R2 safely
 */
export const deleteObjects = async (
  keysOrUrls: string[]
): Promise<{ deleted: string[]; errors: any[] }> => {
  const keys = keysOrUrls
    .map((item) => extractKeyFromUrl(item))
    .filter((k): k is string => Boolean(k));

  if (keys.length === 0) return { deleted: [], errors: [] };

  try {
    const client = getR2Client();
    const bucket = getR2BucketName();

    const response = await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: keys.map((Key) => ({ Key })),
          Quiet: false,
        },
      })
    );

    const deleted = (response.Deleted || []).map((d) => d.Key!).filter(Boolean);
    const errors = response.Errors || [];

    return { deleted, errors };
  } catch (err) {
    console.error('[R2] Batch deletion error:', err);
    return { deleted: [], errors: [err] };
  }
};
