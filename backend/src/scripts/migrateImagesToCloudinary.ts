import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import axios from 'axios';
import { connectDB } from '../config/db';
import Product from '../models/Product';
import Category, { normalizeCategoryImage } from '../models/Category';
import CMSConfig from '../models/CMSConfig';
import { isCloudinaryConfigured, isCloudinaryUrl } from '../services/cloudinaryService';
import { findOrCreateAsset, processImageBuffer } from '../services/imageAssetService';

const isDryRun = process.argv.includes('--dry-run');

interface MigrationStats {
  checked: number;
  alreadyOnCloudinary: number;
  migrated: number;
  reused: number;
  failed: number;
  errors: Array<{ item: string; url: string; error: string }>;
}

const stats: MigrationStats = {
  checked: 0,
  alreadyOnCloudinary: 0,
  migrated: 0,
  reused: 0,
  failed: 0,
  errors: [],
};

const getImageBuffer = async (url: string): Promise<Buffer | null> => {
  if (url.startsWith('/uploads/') || url.startsWith('uploads/')) {
    const cleanRel = url.replace(/^\/+/, '').replace(/^uploads\//, '');
    const candidates = [
      path.join(__dirname, '../../uploads', cleanRel),
      path.join(__dirname, '../../uploads/products', path.basename(cleanRel)),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate);
      }
    }
    throw new Error(`Local file not found on disk: ${url}`);
  }

  if (/^https?:\/\//i.test(url)) {
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 15000,
      headers: {
        'User-Agent': 'QuickSolutions-Cloudinary-Migrator/1.0',
      },
    });
    return Buffer.from(response.data);
  }

  return null;
};

const migrateImage = async (
  originalUrl: string,
  options: { folder: string; maxDimension?: number }
): Promise<{ url: string; publicId: string } | null> => {
  stats.checked++;

  if (!originalUrl || typeof originalUrl !== 'string') {
    return null;
  }

  if (isCloudinaryUrl(originalUrl)) {
    stats.alreadyOnCloudinary++;
    return null;
  }

  try {
    const rawBuffer = await getImageBuffer(originalUrl);
    if (!rawBuffer) {
      throw new Error(`Unable to resolve image source: ${originalUrl}`);
    }

    const processed = await processImageBuffer(rawBuffer, {
      maxDimension: options.maxDimension || 1600,
      originalName: path.basename(originalUrl),
    });

    if (isDryRun) {
      stats.migrated++;
      console.log(`  [Dry Run] Would migrate: ${originalUrl.slice(0, 60)}`);
      return null;
    }

    const res = await findOrCreateAsset(processed, {
      uploadedBy: 'migration-cloudinary',
      originalName: path.basename(originalUrl),
    });

    if (res.reused) {
      stats.reused++;
    } else {
      stats.migrated++;
    }
    console.log(
      `  ✓ ${res.reused ? 'Reused' : 'Migrated'}: ${originalUrl.slice(0, 45)}... -> ${res.asset.url}`
    );
    return { url: res.asset.url, publicId: res.asset.publicId };
  } catch (err: any) {
    stats.failed++;
    const errMsg = err?.message || String(err);
    stats.errors.push({ item: options.folder, url: originalUrl, error: errMsg });
    console.error(`  ✗ Failed: ${originalUrl} (${errMsg})`);
    return null;
  }
};

export const runCloudinaryMigration = async () => {
  console.log('====================================================');
  console.log('   Quick Solutions - Cloudinary Image Migration     ');
  console.log('====================================================');
  console.log(`Mode: ${isDryRun ? 'DRY RUN (no uploads or DB writes)' : 'LIVE'}\n`);

  if (!isCloudinaryConfigured()) {
    console.error('❌ Cloudinary credentials are NOT configured.');
    console.error('Please configure the following in your backend/.env:');
    console.error('  - CLOUDINARY_CLOUD_NAME');
    console.error('  - CLOUDINARY_API_KEY');
    console.error('  - CLOUDINARY_API_SECRET');
    console.error('  (or CLOUDINARY_URL)\n');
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
      const migrated = await migrateImage(imgUrl, { folder: 'products', maxDimension: 1600 });
      if (migrated && migrated.url !== imgUrl) {
        newImages.push(migrated.url);
        changed = true;
      } else {
        newImages.push(imgUrl);
      }
    }

    if (changed && !isDryRun) {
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
      const migrated = await migrateImage(imgObj.url, { folder: 'categories', maxDimension: 1200 });
      if (migrated && migrated.url !== imgObj.url && !isDryRun) {
        cat.image = { url: migrated.url, publicId: migrated.publicId };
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

    if (cms.heroBanners && Array.isArray(cms.heroBanners)) {
      for (const hb of cms.heroBanners) {
        if (hb.image) {
          const migrated = await migrateImage(hb.image, { folder: 'banners', maxDimension: 1600 });
          if (migrated && migrated.url !== hb.image) {
            hb.image = migrated.url;
            cmsChanged = true;
          }
        }
      }
    }

    if (cms.promoBanner?.image) {
      const migrated = await migrateImage(cms.promoBanner.image, {
        folder: 'banners',
        maxDimension: 1600,
      });
      if (migrated && migrated.url !== cms.promoBanner.image) {
        cms.promoBanner.image = migrated.url;
        cmsChanged = true;
      }
    }

    if (cms.dealOfTheDay?.image) {
      const migrated = await migrateImage(cms.dealOfTheDay.image, {
        folder: 'banners',
        maxDimension: 1600,
      });
      if (migrated && migrated.url !== cms.dealOfTheDay.image) {
        cms.dealOfTheDay.image = migrated.url;
        cmsChanged = true;
      }
    }

    if (cmsChanged && !isDryRun) {
      await cms.save();
      console.log('Updated CMS Banners in MongoDB.\n');
    }
  }

  // ── Summary Report ────────────────────────────────────────────────────────────
  console.log('====================================================');
  console.log('        Cloudinary Migration Summary Report         ');
  console.log('====================================================');
  console.log(`Total Images Checked:    ${stats.checked}`);
  console.log(`Already on Cloudinary:   ${stats.alreadyOnCloudinary}`);
  console.log(`Newly Migrated:          ${stats.migrated}`);
  console.log(`Deduplicated / Reused:   ${stats.reused}`);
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
  runCloudinaryMigration().catch((err) => {
    console.error('Fatal Migration Error:', err);
    process.exit(1);
  });
}
