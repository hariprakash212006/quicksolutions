import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import axios from 'axios';
import sharp from 'sharp';
import { connectDB } from '../config/db';
import Product from '../models/Product';
import Category, { normalizeCategoryImage } from '../models/Category';
import CMSConfig from '../models/CMSConfig';
import ImageAsset from '../models/ImageAsset';
import {
  deleteFromCloudinary,
  extractPublicIdFromUrl,
  getCloudinaryUrl,
  isCloudinaryConfigured,
} from '../services/cloudinaryService';
import { computeImageHash, isManagedStorageRef } from '../services/imageAssetService';

interface ScannedRef {
  entity: 'Product' | 'Category' | 'CMSConfig';
  docId: string;
  ref: string;
  key: string;
}

interface HashGroupItem {
  key: string;
  url: string;
  size: number;
  width?: number;
  height?: number;
  mimeType: string;
  refs: ScannedRef[];
}

const args = new Set(process.argv.slice(2));
const isDryRun = args.has('--dry-run');
const shouldDedupeRefs = args.has('--dedupe-refs');
const shouldDeleteDuplicates = args.has('--delete-duplicates');

const readManagedBuffer = async (ref: string): Promise<Buffer | null> => {
  const key = extractPublicIdFromUrl(ref);
  if (key) {
    const localCandidates = [
      path.join(__dirname, '../../uploads', key),
      path.join(__dirname, '../../uploads', `${key}.webp`),
    ];
    for (const localCandidate of localCandidates) {
      if (fs.existsSync(localCandidate)) {
        return fs.readFileSync(localCandidate);
      }
    }
  }

  if (/^https?:\/\//i.test(ref)) {
    const res = await axios.get(ref, { responseType: 'arraybuffer', timeout: 15000 });
    return Buffer.from(res.data);
  }

  return null;
};

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const runImageAssetMigration = async () => {
  console.log('==========================================================');
  console.log('   Quick Solutions — ImageAsset Deduplication Scan  ');
  console.log('==========================================================');
  console.log(`Mode: ${isDryRun ? 'DRY RUN (no DB or R2 writes)' : 'LIVE'}`);
  console.log(`Rewrite duplicate refs: ${shouldDedupeRefs}`);
  console.log(`Delete duplicate R2 objects: ${shouldDeleteDuplicates}\n`);

  await connectDB();

  const [products, categories, cmsConfigs] = await Promise.all([
    Product.find().lean(),
    Category.find().lean(),
    CMSConfig.find().lean(),
  ]);

  const managedRefs: ScannedRef[] = [];
  let externalSkipped = 0;

  const collectRef = (entity: ScannedRef['entity'], docId: string, rawRef?: string) => {
    if (!rawRef || typeof rawRef !== 'string') return;
    const trimmed = rawRef.trim();
    if (!trimmed) return;
    if (!isManagedStorageRef(trimmed)) {
      externalSkipped++;
      return;
    }
    const key = extractPublicIdFromUrl(trimmed) || trimmed;
    managedRefs.push({ entity, docId, ref: trimmed, key });
  };

  for (const p of products) {
    for (const img of p.images || []) {
      collectRef('Product', String(p._id), img);
    }
    for (const v of p.variants || []) {
      for (const img of v.images || []) {
        collectRef('Product', String(p._id), img);
      }
    }
  }

  for (const c of categories) {
    const imgObj = normalizeCategoryImage(c.image);
    collectRef('Category', String(c._id), imgObj.url || imgObj.publicId);
  }

  for (const cms of cmsConfigs) {
    for (const hb of cms.heroBanners || []) {
      collectRef('CMSConfig', String(cms._id), hb.image);
    }
    if (cms.promoBanner?.image) collectRef('CMSConfig', String(cms._id), cms.promoBanner.image);
    if (cms.dealOfTheDay?.image) collectRef('CMSConfig', String(cms._id), cms.dealOfTheDay.image);
  }

  // Group refs by unique object key first so each object is downloaded/hashed once
  const byKey = new Map<string, { url: string; refs: ScannedRef[] }>();
  for (const item of managedRefs) {
    if (!byKey.has(item.key)) {
      const canonicalUrl =
        /^https?:\/\//i.test(item.ref) || item.ref.startsWith('/uploads/')
          ? item.ref
          : isCloudinaryConfigured()
          ? getCloudinaryUrl(item.key)
          : `/uploads/${item.key}`;
      byKey.set(item.key, { url: canonicalUrl, refs: [] });
    }
    byKey.get(item.key)!.refs.push(item);
  }

  console.log(`Scanned ${managedRefs.length} managed references across ${byKey.size} unique object keys.`);
  console.log(`Skipped ${externalSkipped} external/non-managed image URLs.\n`);

  const hashGroups = new Map<string, HashGroupItem[]>();
  let readFailures = 0;

  for (const [key, info] of byKey.entries()) {
    try {
      const buffer = await readManagedBuffer(info.url);
      if (!buffer) {
        console.warn(`  ⚠ Could not read object: ${key}`);
        readFailures++;
        continue;
      }

      const hash = computeImageHash(buffer);
      let meta: any = {};
      try {
        meta = await sharp(buffer).metadata();
      } catch {
        // Non-fatal metadata miss
      }

      const entry: HashGroupItem = {
        key,
        url: info.url,
        size: buffer.length,
        width: meta.width,
        height: meta.height,
        mimeType: meta.format ? `image/${meta.format}` : 'image/webp',
        refs: info.refs,
      };

      if (!hashGroups.has(hash)) hashGroups.set(hash, []);
      hashGroups.get(hash)!.push(entry);
    } catch (err: any) {
      readFailures++;
      console.error(`  ✗ Error inspecting ${key}: ${err?.message || err}`);
    }
  }

  let duplicateObjectCount = 0;
  let estimatedSavingsBytes = 0;
  let assetsCreated = 0;
  let assetsExisting = 0;
  const objectsToDelete: string[] = [];
  const rewriteMappings = new Map<string, { canonicalUrl: string; canonicalKey: string }>();

  for (const [hash, items] of hashGroups.entries()) {
    const existingAsset = await ImageAsset.findOne({ hash }).lean();
    // Choose canonical item: existing ImageAsset -> assets/<hash>.webp -> first item
    const canonicalItem =
      (existingAsset && items.find((i) => i.key === existingAsset.publicId)) ||
      items.find((i) => i.key === `assets/${hash}.webp`) ||
      items[0];

    const canonicalUrl = existingAsset?.url || canonicalItem.url;
    const canonicalKey = existingAsset?.publicId || canonicalItem.key;

    if (items.length > 1) {
      console.log(`Duplicate group detected (hash: ${hash.slice(0, 12)}...):`);
      console.log(`  Canonical: ${canonicalKey}`);
      for (const dup of items) {
        if (dup.key !== canonicalKey) {
          duplicateObjectCount++;
          estimatedSavingsBytes += dup.size;
          objectsToDelete.push(dup.key);
          rewriteMappings.set(dup.key, { canonicalUrl, canonicalKey });
          rewriteMappings.set(dup.url, { canonicalUrl, canonicalKey });
          console.log(`  Duplicate: ${dup.key} (${formatBytes(dup.size)}, ${dup.refs.length} ref(s))`);
        }
      }
    }

    if (!existingAsset) {
      if (!isDryRun) {
        try {
          await ImageAsset.create({
            hash,
            url: canonicalUrl,
            publicId: canonicalKey,
            mimeType: canonicalItem.mimeType,
            width: canonicalItem.width,
            height: canonicalItem.height,
            size: canonicalItem.size,
          });
          assetsCreated++;
        } catch (err: any) {
          if (err?.code === 11000) assetsExisting++;
          else console.error(`  ✗ Failed to create ImageAsset for ${canonicalKey}:`, err);
        }
      } else {
        assetsCreated++;
      }
    } else {
      assetsExisting++;
    }
  }

  // Optional reference deduplication & verified duplicate R2 cleanup
  let refsUpdated = 0;
  let duplicatesDeleted = 0;

  if (!isDryRun && shouldDedupeRefs && rewriteMappings.size > 0) {
    console.log('\nUpdating duplicate references to canonical assets...');

    for (const p of products) {
      let dirty = false;
      const newImages = (p.images || []).map((img) => {
        const k = extractPublicIdFromUrl(img) || img;
        const map = rewriteMappings.get(img) || rewriteMappings.get(k);
        if (map && img !== map.canonicalUrl) {
          dirty = true;
          refsUpdated++;
          return map.canonicalUrl;
        }
        return img;
      });
      if (dirty) {
        await Product.updateOne({ _id: p._id }, { $set: { images: newImages } });
      }
    }

    for (const c of categories) {
      const imgObj = normalizeCategoryImage(c.image);
      const k = extractPublicIdFromUrl(imgObj.url || imgObj.publicId) || '';
      const map = rewriteMappings.get(imgObj.url) || rewriteMappings.get(k);
      if (map) {
        await Category.updateOne(
          { _id: c._id },
          { $set: { image: { url: map.canonicalUrl, publicId: map.canonicalKey } } }
        );
        refsUpdated++;
      }
    }

    for (const cms of cmsConfigs) {
      let cmsDirty = false;
      const heroBanners = (cms.heroBanners || []).map((hb) => {
        const k = extractPublicIdFromUrl(hb.image) || hb.image;
        const map = rewriteMappings.get(hb.image) || rewriteMappings.get(k);
        if (map && hb.image !== map.canonicalUrl) {
          cmsDirty = true;
          refsUpdated++;
          return { ...hb, image: map.canonicalUrl };
        }
        return hb;
      });

      const updateFields: Record<string, any> = {};
      if (cmsDirty) updateFields.heroBanners = heroBanners;

      if (cms.promoBanner?.image) {
        const k = extractPublicIdFromUrl(cms.promoBanner.image) || cms.promoBanner.image;
        const map = rewriteMappings.get(cms.promoBanner.image) || rewriteMappings.get(k);
        if (map && cms.promoBanner.image !== map.canonicalUrl) {
          updateFields['promoBanner.image'] = map.canonicalUrl;
          cmsDirty = true;
          refsUpdated++;
        }
      }

      if (cms.dealOfTheDay?.image) {
        const k = extractPublicIdFromUrl(cms.dealOfTheDay.image) || cms.dealOfTheDay.image;
        const map = rewriteMappings.get(cms.dealOfTheDay.image) || rewriteMappings.get(k);
        if (map && cms.dealOfTheDay.image !== map.canonicalUrl) {
          updateFields['dealOfTheDay.image'] = map.canonicalUrl;
          cmsDirty = true;
          refsUpdated++;
        }
      }

      if (cmsDirty) {
        await CMSConfig.updateOne({ _id: cms._id }, { $set: updateFields });
      }
    }

    if (shouldDeleteDuplicates && objectsToDelete.length > 0 && isCloudinaryConfigured()) {
      console.log(`\nDeleting ${objectsToDelete.length} verified duplicate Cloudinary asset(s)...`);
      for (const dupKey of objectsToDelete) {
        const res = await deleteFromCloudinary(dupKey);
        if (res.success) duplicatesDeleted++;
      }
    }
  }

  console.log('\n==========================================================');
  console.log('                 ImageAsset Migration Report              ');
  console.log('==========================================================');
  console.log(`Unique image hashes:        ${hashGroups.size}`);
  console.log(`Existing ImageAssets:       ${assetsExisting}`);
  console.log(
    `${isDryRun ? 'Would create' : 'Created'} ImageAssets:     ${assetsCreated}`
  );
  console.log(`Duplicate objects found:    ${duplicateObjectCount}`);
  console.log(`Estimated storage savings:  ${formatBytes(estimatedSavingsBytes)}`);
  console.log(`Read/inspection failures:   ${readFailures}`);
  if (!isDryRun && shouldDedupeRefs) {
    console.log(`References rewritten:       ${refsUpdated}`);
    console.log(`Duplicate R2 deleted:       ${duplicatesDeleted}`);
  }
  console.log('==========================================================\n');

  await mongoose.disconnect();
};

if (require.main === module) {
  runImageAssetMigration().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
