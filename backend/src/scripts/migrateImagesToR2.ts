import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import sharp from 'sharp';
import axios from 'axios';
import { connectDB } from '../config/db';
import Product from '../models/Product';
import Category, { normalizeCategoryImage } from '../models/Category';
import CMSConfig from '../models/CMSConfig';
import {
  isR2Configured,
  uploadObject,
  objectExists,
  generateSecureObjectKey,
  getR2PublicUrl,
} from '../services/r2Service';

interface MigrationStats {
  checked: number;
  alreadyMigrated: number;
  migrated: number;
  failed: number;
  errors: Array<{ item: string; url: string; error: string }>;
}

const stats: MigrationStats = {
  checked: 0,
  alreadyMigrated: 0,
  migrated: 0,
  failed: 0,
  errors: [],
};

const isAlreadyOnR2 = (url: string): boolean => {
  if (!url) return false;
  const publicUrl = getR2PublicUrl();
  if (publicUrl && url.startsWith(publicUrl)) return true;
  if (url.includes('.r2.cloudflarestorage.com') || url.includes('.r2.dev')) return true;
  return false;
};

/**
 * Loads an image from local disk or downloads from external URL
 */
const getImageBuffer = async (url: string): Promise<{ buffer: Buffer; contentType: string } | null> => {
  // 1. Local disk file
  if (url.startsWith('/uploads/') || url.startsWith('uploads/')) {
    const filename = path.basename(url);
    const localPath = path.join(__dirname, '../../uploads/products', filename);
    if (!fs.existsSync(localPath)) {
      throw new Error(`Local file not found on disk: ${localPath}`);
    }
    const buffer = fs.readFileSync(localPath);
    return { buffer, contentType: 'image/webp' };
  }

  // 2. HTTP/HTTPS URL
  if (/^https?:\/\//i.test(url)) {
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 15000,
      headers: {
        'User-Agent': 'QuickSolutions-R2-Migrator/1.0',
      },
    });

    const contentType = String(response.headers['content-type'] || 'image/jpeg');
    return { buffer: Buffer.from(response.data), contentType };
  }

  return null;
};

/**
 * Migrates a single image to Cloudflare R2
 */
const migrateImage = async (
  originalUrl: string,
  options: { folder: string; prefix?: string; entityId?: string }
): Promise<string | null> => {
  stats.checked++;

  if (!originalUrl || typeof originalUrl !== 'string') {
    return null;
  }

  if (isAlreadyOnR2(originalUrl)) {
    stats.alreadyMigrated++;
    return originalUrl;
  }

  try {
    const fileData = await getImageBuffer(originalUrl);
    if (!fileData) {
      throw new Error(`Unable to resolve image source: ${originalUrl}`);
    }

    // Convert & optimize to WebP with Sharp
    const optimizedBuffer = await sharp(fileData.buffer)
      .resize(1600, 1600, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();

    const key = generateSecureObjectKey({
      folder: options.folder,
      prefix: options.prefix || 'migrated',
      entityId: options.entityId,
      extension: 'webp',
    });

    const result = await uploadObject({
      key,
      buffer: optimizedBuffer,
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: {
        migratedFrom: encodeURIComponent(originalUrl.slice(0, 100)),
        migratedAt: new Date().toISOString(),
      },
    });

    // Verification step
    const exists = await objectExists(key);
    if (!exists) {
      throw new Error(`Verification failed: object "${key}" not found in R2 after upload`);
    }

    stats.migrated++;
    console.log(`  ✓ Migrated: ${originalUrl.slice(0, 45)}... -> ${result.url}`);
    return result.url;
  } catch (err: any) {
    stats.failed++;
    const errMsg = err?.message || String(err);
    stats.errors.push({ item: options.folder, url: originalUrl, error: errMsg });
    console.error(`  ✗ Failed: ${originalUrl} (${errMsg})`);
    return null;
  }
};

export const runMigration = async () => {
  console.log('====================================================');
  console.log('   Quick Solutions For U - Cloudflare R2 Migration   ');
  console.log('====================================================\n');

  if (!isR2Configured()) {
    console.error('❌ Cloudflare R2 credentials are NOT configured.');
    console.error('Please configure the following in your backend/.env:');
    console.error('  - R2_ACCOUNT_ID');
    console.error('  - R2_ACCESS_KEY_ID');
    console.error('  - R2_SECRET_ACCESS_KEY');
    console.error('  - R2_BUCKET_NAME');
    console.error('  - R2_PUBLIC_URL\n');
    process.exit(1);
  }

  await connectDB();
  console.log('Connected to MongoDB.\n');

  // ── 1. Migrate Products ───────────────────────────────────────────────────────
  console.log('1. Scanning Products...');
  const products = await Product.find();
  console.log(`Found ${products.length} products to check.\n`);

  for (const product of products) {
    let changed = false;
    const newImages: string[] = [];

    for (const imgUrl of product.images || []) {
      const newUrl = await migrateImage(imgUrl, {
        folder: 'products',
        prefix: product.slug || product.name,
        entityId: product._id.toString(),
      });

      if (newUrl && newUrl !== imgUrl) {
        newImages.push(newUrl);
        changed = true;
      } else {
        newImages.push(imgUrl);
      }
    }

    if (changed) {
      product.images = newImages;
      await product.save();
      console.log(`Updated Product: "${product.name}" (${product._id})\n`);
    }
  }

  // ── 2. Migrate Categories ─────────────────────────────────────────────────────
  console.log('2. Scanning Categories...');
  const categories = await Category.find();
  console.log(`Found ${categories.length} categories to check.\n`);

  for (const cat of categories) {
    const imgObj = normalizeCategoryImage(cat.image);
    if (imgObj.url) {
      const newUrl = await migrateImage(imgObj.url, {
        folder: 'categories',
        prefix: cat.slug || cat.name,
        entityId: cat._id.toString(),
      });

      if (newUrl && newUrl !== imgObj.url) {
        cat.image = { url: newUrl, publicId: imgObj.publicId || '' };
        await cat.save();
        console.log(`Updated Category: "${cat.name}"\n`);
      }
    }
  }

  // ── 3. Migrate CMS Config Banners ─────────────────────────────────────────────
  console.log('3. Scanning CMS Banners...');
  const cmsConfigs = await CMSConfig.find();
  for (const cms of cmsConfigs) {
    let cmsChanged = false;

    // Hero banners
    if (cms.heroBanners && Array.isArray(cms.heroBanners)) {
      for (const hb of cms.heroBanners) {
        if (hb.image) {
          const newUrl = await migrateImage(hb.image, {
            folder: 'banners',
            prefix: 'hero',
          });
          if (newUrl && newUrl !== hb.image) {
            hb.image = newUrl;
            cmsChanged = true;
          }
        }
      }
    }

    // Promo banner
    if (cms.promoBanner?.image) {
      const newUrl = await migrateImage(cms.promoBanner.image, {
        folder: 'banners',
        prefix: 'promo',
      });
      if (newUrl && newUrl !== cms.promoBanner.image) {
        cms.promoBanner.image = newUrl;
        cmsChanged = true;
      }
    }

    // Deal of the day
    if (cms.dealOfTheDay?.image) {
      const newUrl = await migrateImage(cms.dealOfTheDay.image, {
        folder: 'banners',
        prefix: 'deal',
      });
      if (newUrl && newUrl !== cms.dealOfTheDay.image) {
        cms.dealOfTheDay.image = newUrl;
        cmsChanged = true;
      }
    }

    if (cmsChanged) {
      await cms.save();
      console.log('Updated CMS Banners in MongoDB.\n');
    }
  }

  // ── Summary Report ────────────────────────────────────────────────────────────
  console.log('====================================================');
  console.log('              Migration Summary Report              ');
  console.log('====================================================');
  console.log(`Total Images Checked:    ${stats.checked}`);
  console.log(`Already on R2:           ${stats.alreadyMigrated}`);
  console.log(`Successfully Migrated:   ${stats.migrated}`);
  console.log(`Failed Migrations:       ${stats.failed}`);

  if (stats.errors.length > 0) {
    console.log('\nErrors encountered:');
    stats.errors.forEach((e, idx) => {
      console.log(`  ${idx + 1}. [${e.item}] ${e.url} -> ${e.error}`);
    });
  }
  console.log('====================================================\n');

  await mongoose.disconnect();
  console.log('Database disconnected. Migration finished.');
};

if (require.main === module) {
  runMigration().catch((err) => {
    console.error('Fatal Migration Error:', err);
    process.exit(1);
  });
}
