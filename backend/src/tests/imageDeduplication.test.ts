import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import crypto from 'crypto';
import mongoose from 'mongoose';

import ImageAsset from '../models/ImageAsset';
import Product from '../models/Product';
import Category from '../models/Category';
import CMSConfig from '../models/CMSConfig';
import * as cloudinaryService from '../services/cloudinaryService';
import {
  computeImageHash,
  processImageBuffer,
  findOrCreateAsset,
  isAssetReferenced,
  deleteAssetIfUnused,
} from '../services/imageAssetService';

/**
 * Helper to create valid distinct PNG image buffers via Sharp
 */
async function makeSampleImage(color: { r: number; g: number; b: number }, width = 64, height = 64): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

/**
 * Lightweight in-memory stub harness for Mongoose + R2 so tests run deterministically
 * offline without mutating any live MongoDB or Cloudflare R2 bucket.
 */
function setupInMemoryHarness() {
  const cloudStore = new Map<string, Buffer>();
  const assetsStore: any[] = [];
  const productsStore: any[] = [];
  const categoriesStore: any[] = [];
  const cmsStore: any[] = [];

  let cloudUploadCalls = 0;
  let cloudDeleteCalls = 0;

  // Stub env & cloudinaryService functions
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = 'test-secret';
  process.env.CLOUDINARY_FOLDER = 'quick-solutions';

  const origUpload = cloudinaryService.uploadBufferToCloudinary;
  const origDelete = cloudinaryService.deleteFromCloudinary;

  (cloudinaryService as any).uploadBufferToCloudinary = async (opts: any) => {
    cloudUploadCalls++;
    const fullId = opts.publicId.startsWith('quick-solutions/')
      ? opts.publicId
      : `quick-solutions/${opts.publicId}`;
    cloudStore.set(fullId, opts.buffer);
    return {
      publicId: fullId,
      url: `https://res.cloudinary.com/test-cloud/image/upload/${fullId}.webp`,
      size: opts.buffer.length,
      format: 'webp',
    };
  };

  (cloudinaryService as any).deleteFromCloudinary = async (publicIdOrUrl: string) => {
    cloudDeleteCalls++;
    const publicId = cloudinaryService.extractPublicIdFromUrl(publicIdOrUrl) || publicIdOrUrl;
    const existed = cloudStore.delete(publicId);
    return { success: existed, publicId };
  };

  const matchIn = (val: any, arr: any[]) => {
    if (Array.isArray(val)) return val.some((v) => arr.includes(v));
    return arr.includes(val);
  };

  const evalProductFilter = (doc: any, filter: any): boolean => {
    if (filter.$or) {
      return filter.$or.some((sub: any) => evalProductFilter(doc, sub));
    }
    if (filter.images?.$in) {
      return matchIn(doc.images || [], filter.images.$in);
    }
    if (filter['variants.images']?.$in) {
      const vImgs = (doc.variants || []).flatMap((v: any) => v.images || []);
      return matchIn(vImgs, filter['variants.images'].$in);
    }
    return false;
  };

  const evalCategoryFilter = (doc: any, filter: any): boolean => {
    if (filter.$or) {
      return filter.$or.some((sub: any) => evalCategoryFilter(doc, sub));
    }
    if (filter['image.publicId']?.$in) {
      return filter['image.publicId'].$in.includes(doc.image?.publicId);
    }
    if (filter['image.url']?.$in) {
      return filter['image.url'].$in.includes(doc.image?.url);
    }
    if (filter.image?.$in) {
      return filter.image.$in.includes(doc.image);
    }
    return false;
  };

  const evalCmsFilter = (doc: any, filter: any): boolean => {
    if (filter.$or) {
      return filter.$or.some((sub: any) => evalCmsFilter(doc, sub));
    }
    if (filter['heroBanners.image']?.$in) {
      const imgs = (doc.heroBanners || []).map((b: any) => b.image);
      return matchIn(imgs, filter['heroBanners.image'].$in);
    }
    if (filter['promoBanner.image']?.$in) {
      return filter['promoBanner.image'].$in.includes(doc.promoBanner?.image);
    }
    if (filter['dealOfTheDay.image']?.$in) {
      return filter['dealOfTheDay.image'].$in.includes(doc.dealOfTheDay?.image);
    }
    return false;
  };

  // Stub Mongoose models
  const origAssetFindOne = ImageAsset.findOne;
  const origAssetCreate = ImageAsset.create;
  const origAssetDeleteOne = ImageAsset.deleteOne;
  const origAssetDeleteMany = ImageAsset.deleteMany;
  const origProductExists = Product.exists;
  const origCategoryExists = Category.exists;
  const origCmsExists = CMSConfig.exists;

  (ImageAsset as any).findOne = (query: any) => ({
    lean: async () => {
      if (query.hash) {
        return assetsStore.find((a) => a.hash === query.hash) || null;
      }
      if (query.$or) {
        return (
          assetsStore.find((a) =>
            query.$or.some(
              (cond: any) =>
                (cond.url && a.url === cond.url) ||
                (cond.publicId && a.publicId === cond.publicId)
            )
          ) || null
        );
      }
      return null;
    },
  });

  (ImageAsset as any).create = async (doc: any) => {
    if (assetsStore.some((a) => a.hash === doc.hash)) {
      const dupErr: any = new Error('E11000 duplicate key error');
      dupErr.code = 11000;
      throw dupErr;
    }
    const created = {
      _id: new mongoose.Types.ObjectId(),
      ...doc,
      createdAt: new Date(),
      updatedAt: new Date(),
      toObject() {
        return { ...this };
      },
    };
    assetsStore.push(created);
    return created;
  };

  (ImageAsset as any).deleteOne = async (filter: any) => {
    const idx = assetsStore.findIndex((a) => String(a._id) === String(filter._id));
    if (idx !== -1) assetsStore.splice(idx, 1);
    return { deletedCount: idx !== -1 ? 1 : 0 };
  };

  (ImageAsset as any).deleteMany = async (filter: any) => {
    let count = 0;
    for (let i = assetsStore.length - 1; i >= 0; i--) {
      const a = assetsStore[i];
      const hit = filter.$or?.some(
        (c: any) =>
          (c.publicId?.$in && c.publicId.$in.includes(a.publicId)) ||
          (c.url?.$in && c.url.$in.includes(a.url))
      );
      if (hit) {
        assetsStore.splice(i, 1);
        count++;
      }
    }
    return { deletedCount: count };
  };

  (Product as any).exists = async (filter: any) => {
    const hit = productsStore.find((p) => evalProductFilter(p, filter));
    return hit ? { _id: hit._id } : null;
  };

  (Category as any).exists = async (filter: any) => {
    const hit = categoriesStore.find((c) => evalCategoryFilter(c, filter));
    return hit ? { _id: hit._id } : null;
  };

  (CMSConfig as any).exists = async (filter: any) => {
    const hit = cmsStore.find((c) => evalCmsFilter(c, filter));
    return hit ? { _id: hit._id } : null;
  };

  return {
    cloudStore,
    assetsStore,
    productsStore,
    categoriesStore,
    cmsStore,
    getCounts: () => ({ cloudUploadCalls, cloudDeleteCalls }),
    resetCounts: () => {
      cloudUploadCalls = 0;
      cloudDeleteCalls = 0;
    },
    restore: () => {
      (cloudinaryService as any).uploadBufferToCloudinary = origUpload;
      (cloudinaryService as any).deleteFromCloudinary = origDelete;
      (ImageAsset as any).findOne = origAssetFindOne;
      (ImageAsset as any).create = origAssetCreate;
      (ImageAsset as any).deleteOne = origAssetDeleteOne;
      (ImageAsset as any).deleteMany = origAssetDeleteMany;
      (Product as any).exists = origProductExists;
      (Category as any).exists = origCategoryExists;
      (CMSConfig as any).exists = origCmsExists;
    },
  };
}

test('Image Deduplication & Shared Asset Lifecycle Suite', async (t) => {
  const h = setupInMemoryHarness();
  t.after(() => h.restore());

  await t.test('Test 1: New image creates 1 Cloudinary asset and 1 ImageAsset', async () => {
    const raw = await makeSampleImage({ r: 10, g: 120, b: 220 });
    const processed = await processImageBuffer(raw, { originalName: 'cam1.png' });
    const result = await findOrCreateAsset(processed, { originalName: 'cam1.png' });

    assert.equal(result.reused, false);
    assert.equal(h.cloudStore.size, 1);
    assert.equal(h.assetsStore.length, 1);
    assert.equal(h.getCounts().cloudUploadCalls, 1);
    assert.match(result.asset.publicId, /^quick-solutions\/assets\/[a-f0-9]{64}$/);
  });

  await t.test('Test 2: Uploading exact same image twice reuses existing Cloudinary asset & ImageAsset', async () => {
    const raw = await makeSampleImage({ r: 10, g: 120, b: 220 });
    const processed = await processImageBuffer(raw, { originalName: 'cam1.png' });
    const result = await findOrCreateAsset(processed, { originalName: 'cam1.png' });

    assert.equal(result.reused, true);
    assert.equal(h.cloudStore.size, 1);
    assert.equal(h.assetsStore.length, 1);
    assert.equal(h.getCounts().cloudUploadCalls, 1); // Still 1!
  });

  await t.test('Test 3: Same image with different filename (camera.jpg vs camera-copy.jpg) resolves to same asset', async () => {
    const raw = await makeSampleImage({ r: 10, g: 120, b: 220 });
    const pA = await processImageBuffer(raw, { originalName: 'camera.jpg' });
    const pB = await processImageBuffer(raw, { originalName: 'camera-copy.jpg' });

    const resA = await findOrCreateAsset(pA, { originalName: 'camera.jpg' });
    const resB = await findOrCreateAsset(pB, { originalName: 'camera-copy.jpg' });

    assert.equal(resA.asset.hash, resB.asset.hash);
    assert.equal(resA.asset.url, resB.asset.url);
    assert.equal(resA.asset.publicId, resB.asset.publicId);
    assert.equal(h.assetsStore.length, 1);
  });

  await t.test('Test 4: Different images create separate Cloudinary assets & ImageAssets', async () => {
    const raw2 = await makeSampleImage({ r: 240, g: 40, b: 40 });
    const processed2 = await processImageBuffer(raw2, { originalName: 'ro-purifier.png' });
    const res2 = await findOrCreateAsset(processed2, { originalName: 'ro-purifier.png' });

    assert.equal(res2.reused, false);
    assert.equal(h.cloudStore.size, 2);
    assert.equal(h.assetsStore.length, 2);
    assert.equal(h.getCounts().cloudUploadCalls, 2);
  });

  await t.test('Test 5: Shared image deletion retains Cloudinary asset when Product B still uses it', async () => {
    const sharedUrl = h.assetsStore[0].url;
    const prodA = { _id: 'prodA', images: [sharedUrl], variants: [] };
    const prodB = { _id: 'prodB', images: [sharedUrl], variants: [] };
    h.productsStore.push(prodA, prodB);

    // Remove from Product A
    prodA.images = [];
    assert.equal(await isAssetReferenced(sharedUrl), true);

    const delRes = await deleteAssetIfUnused(sharedUrl);
    assert.equal(delRes.retained, true);
    assert.equal(delRes.deletedFromCloudinary, false);
    assert.equal(h.cloudStore.size, 2);
    assert.equal(h.assetsStore.length, 2);
  });

  await t.test('Test 6: Last reference deletion removes both Cloudinary asset and ImageAsset', async () => {
    const sharedUrl = h.assetsStore[0].url;
    // Remove from Product B too (last reference)
    h.productsStore[1].images = [];
    assert.equal(await isAssetReferenced(sharedUrl), false);

    const delRes = await deleteAssetIfUnused(sharedUrl);
    assert.equal(delRes.retained, false);
    assert.equal(delRes.deletedFromCloudinary, true);
    assert.equal(h.cloudStore.size, 1);
    assert.equal(h.assetsStore.length, 1);
  });

  await t.test('Test 7: Concurrent uploads resolve race condition with 1 canonical ImageAsset', async () => {
    const rawConcurrent = await makeSampleImage({ r: 15, g: 200, b: 90 });
    const processed = await processImageBuffer(rawConcurrent, { originalName: 'concurrent.png' });

    // Force a simulated race where initial findOne returns null for both, then second create throws E11000
    const origFindOne = ImageAsset.findOne;
    let firstLookupCount = 0;
    (ImageAsset as any).findOne = (query: any) => ({
      lean: async () => {
        if (query.hash && firstLookupCount < 2) {
          firstLookupCount++;
          return null; // Simulate both concurrent requests passing initial check
        }
        return origFindOne.call(ImageAsset, query).lean();
      },
    });

    const [res1, res2] = await Promise.all([
      findOrCreateAsset(processed, { originalName: 'concurrent-a.png' }),
      findOrCreateAsset(processed, { originalName: 'concurrent-b.png' }),
    ]);

    (ImageAsset as any).findOne = origFindOne;

    assert.equal(res1.asset.hash, res2.asset.hash);
    assert.equal(res1.asset.url, res2.asset.url);
    assert.equal(res2.reused, true);
    const matchingAssets = h.assetsStore.filter(
      (a) => a.hash === computeImageHash(processed.buffer)
    );
    assert.equal(matchingAssets.length, 1);
  });

  await t.test('Test 8: Legacy product/category image without ImageAsset works and deletes safely when unreferenced', async () => {
    const legacyKey = 'products/legacy-cam-123';
    const legacyUrl = `https://res.cloudinary.com/test-cloud/image/upload/${legacyKey}.webp`;
    h.cloudStore.set(legacyKey, crypto.randomBytes(128));

    // Referenced by a Category -> must NOT delete
    h.categoriesStore.push({
      _id: 'catLegacy',
      image: { url: legacyUrl, publicId: legacyKey },
    });

    const retainedRes = await deleteAssetIfUnused(legacyUrl);
    assert.equal(retainedRes.retained, true);
    assert.equal(h.cloudStore.has(legacyKey), true);

    // Unreference from Category -> must delete safely even without ImageAsset record
    h.categoriesStore.length = 0;
    const deletedRes = await deleteAssetIfUnused(legacyUrl);
    assert.equal(deletedRes.retained, false);
    assert.equal(deletedRes.deletedFromCloudinary, true);
    assert.equal(h.cloudStore.has(legacyKey), false);
  });
});
