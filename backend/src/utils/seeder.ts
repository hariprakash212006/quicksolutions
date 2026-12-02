import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User';
import Category, { normalizeCategoryImage } from '../models/Category';
import Product from '../models/Product';
import Coupon from '../models/Coupon';

interface SeedCategoryNode {
  name: string;
  slug: string;
  description: string;
  image: string;
  sortOrder: number;
  children?: SeedCategoryNode[];
}

const INITIAL_CATEGORY_TREE: SeedCategoryNode[] = [
  {
    name: 'CCTV Camera',
    slug: 'cctv-camera',
    description: 'Complete range of HD, IP, Wi-Fi, 4G & Solar CCTV surveillance cameras & recorders',
    image: 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&auto=format&fit=crop&q=80',
    sortOrder: 1,
    children: [
      {
        name: 'CP PLUS',
        slug: 'cp-plus',
        description: 'CP PLUS HD, IP cameras, DVRs, NVRs & 4G/Solar surveillance systems',
        image: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80',
        sortOrder: 1,
        children: [
          {
            name: 'CP PLUS Cameras',
            slug: 'cp-plus-cameras',
            description: 'CP PLUS Dome, Bullet, Guard+ Full-Color & IP surveillance cameras',
            image: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80',
            sortOrder: 1,
          },
          {
            name: 'DVR / NVR',
            slug: 'cp-plus-dvr-nvr',
            description: 'CP PLUS 4, 8, 16 & 32 Channel Digital & Network Video Recorders',
            image: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=800&auto=format&fit=crop&q=80',
            sortOrder: 2,
          },
          {
            name: '4G / Solar Cameras',
            slug: 'cp-plus-4g-solar-cameras',
            description: 'CP PLUS 4G SIM & Solar-powered wireless outdoor security cameras',
            image: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?w=800&auto=format&fit=crop&q=80',
            sortOrder: 3,
          },
        ],
      },
      {
        name: 'HIKVISION',
        slug: 'hikvision',
        description: 'Hikvision ColorVu, AcuSense, DVR/NVR & PTZ surveillance solutions',
        image: 'https://images.unsplash.com/photo-1580894732444-8ecded7900cd?w=800&auto=format&fit=crop&q=80',
        sortOrder: 2,
        children: [
          {
            name: 'HIKVISION Cameras',
            slug: 'hikvision-cameras',
            description: 'Hikvision ColorVu, AcuSense & Turbo HD Dome and Bullet cameras',
            image: 'https://images.unsplash.com/photo-1580894732444-8ecded7900cd?w=800&auto=format&fit=crop&q=80',
            sortOrder: 1,
          },
          {
            name: 'DVR / NVR',
            slug: 'hikvision-dvr-nvr',
            description: 'Hikvision AcuSense DVR & 4K NVR recorders',
            image: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=800&auto=format&fit=crop&q=80',
            sortOrder: 2,
          },
          {
            name: 'PTZ / 4G / Solar Cameras',
            slug: 'hikvision-ptz-4g-solar-cameras',
            description: 'Hikvision Speed Dome PTZ, 4G SIM & Solar surveillance cameras',
            image: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?w=800&auto=format&fit=crop&q=80',
            sortOrder: 3,
          },
        ],
      },
      {
        name: 'Dahua',
        slug: 'dahua',
        description: 'Dahua Full-Color, WizSense cameras, XVR/NVR & wireless solutions',
        image: 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&auto=format&fit=crop&q=80',
        sortOrder: 3,
        children: [
          {
            name: 'Dahua Cameras',
            slug: 'dahua-cameras',
            description: 'Dahua HDCVI, WizSense & Full-Color IP security cameras',
            image: 'https://images.unsplash.com/photo-1582139329536-e7284fece509?w=800&auto=format&fit=crop&q=80',
            sortOrder: 1,
          },
          {
            name: 'DVR / NVR',
            slug: 'dahua-dvr-nvr',
            description: 'Dahua XVR Penta-brid DVRs & WizSense NVRs',
            image: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=800&auto=format&fit=crop&q=80',
            sortOrder: 2,
          },
          {
            name: '4G / Solar Cameras',
            slug: 'dahua-4g-solar-cameras',
            description: 'Dahua 4G & Solar off-grid wireless cameras',
            image: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?w=800&auto=format&fit=crop&q=80',
            sortOrder: 3,
          },
        ],
      },
      {
        name: 'UNV',
        slug: 'unv',
        description: 'Uniview (UNV) IP cameras, NVR recorders & outdoor solar kits',
        image: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80',
        sortOrder: 4,
        children: [
          {
            name: 'UNV Cameras',
            slug: 'unv-cameras',
            description: 'UNV LightHunter & ColorHunter IP security cameras',
            image: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80',
            sortOrder: 1,
          },
          {
            name: 'DVR / NVR',
            slug: 'unv-dvr-nvr',
            description: 'UNV Ultra 265 Network Video Recorders & XVR systems',
            image: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=800&auto=format&fit=crop&q=80',
            sortOrder: 2,
          },
          {
            name: '4G / Solar Cameras',
            slug: 'unv-4g-solar-cameras',
            description: 'UNV 4G LTE & Solar battery surveillance cameras',
            image: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?w=800&auto=format&fit=crop&q=80',
            sortOrder: 3,
          },
        ],
      },
    ],
  },
  {
    name: 'RO Water Purifiers',
    slug: 'ro-water-purifiers',
    description: 'Domestic & commercial RO + UV + UF + Alkaline water purifiers, spares & dispensers',
    image: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=800&auto=format&fit=crop&q=80',
    sortOrder: 2,
    children: [
      {
        name: 'RO Purifiers',
        slug: 'ro-purifiers',
        description: 'Multi-stage RO + UV + UF + Copper Alkaline water purifiers',
        image: 'https://images.unsplash.com/photo-1527661591475-527312dd65f5?w=800&auto=format&fit=crop&q=80',
        sortOrder: 1,
      },
      {
        name: 'RO Spares',
        slug: 'ro-spares',
        description: 'RO Membranes, Booster Pumps, Sediment/Carbon Filters, SMPS & Inline Kits',
        image: 'https://images.unsplash.com/photo-1597733336794-12d05021d510?w=800&auto=format&fit=crop&q=80',
        sortOrder: 2,
      },
      {
        name: 'Water Dispenser',
        slug: 'water-dispenser',
        description: 'Hot, Cold & Normal Water Dispensers for homes & offices',
        image: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=800&auto=format&fit=crop&q=80',
        sortOrder: 3,
      },
    ],
  },
  {
    name: 'Biometric & Access Control',
    slug: 'biometric-access-control',
    description: 'Fingerprint, Face Recognition Attendance & Door Access Control Terminals',
    image: 'https://images.unsplash.com/photo-1558002038-1055907df827?w=800&auto=format&fit=crop&q=80',
    sortOrder: 3,
    children: [
      {
        name: 'Hikvision Biometric',
        slug: 'hikvision-biometric',
        description: 'Hikvision Face, Fingerprint & RFID Attendance & Access Control Systems',
        image: 'https://images.unsplash.com/photo-1558002038-1055907df827?w=800&auto=format&fit=crop&q=80',
        sortOrder: 1,
      },
    ],
  },
  {
    name: 'UPS Inverters',
    slug: 'ups-inverters',
    description: 'Home & Commercial Sine-Wave UPS, Solar Inverters & Power Backup Systems',
    image: 'https://images.unsplash.com/photo-1559302504-64aae6ca6b6d?w=800&auto=format&fit=crop&q=80',
    sortOrder: 4,
  },
  {
    name: 'Batteries',
    slug: 'batteries',
    description: 'Tall Tubular Inverter Batteries, Solar Batteries & SMF Backup Batteries',
    image: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?w=800&auto=format&fit=crop&q=80',
    sortOrder: 5,
  },
];

async function insertTreeNodes(
  nodes: SeedCategoryNode[],
  parentId: mongoose.Types.ObjectId | null = null,
  slugMap: Record<string, any> = {}
): Promise<Record<string, any>> {
  for (const node of nodes) {
    let doc = await Category.findOne({ slug: node.slug });
    if (!doc) {
      doc = await Category.create({
        name: node.name,
        slug: node.slug,
        parentId,
        description: node.description,
        image: { url: node.image, publicId: '' },
        sortOrder: node.sortOrder,
        active: true,
        status: 'active',
      });
    }
    slugMap[node.slug] = doc;
    if (node.children && node.children.length > 0) {
      await insertTreeNodes(node.children, doc._id as mongoose.Types.ObjectId, slugMap);
    }
  }
  return slugMap;
}

export const seedDatabase = async () => {
  try {
    // ── Guard: Only seed if the database is empty ─────────────────────────────
    const existingAdmin = await User.findOne({ role: 'admin' });
    if (existingAdmin) {
      console.log('[Seeder] Database already seeded. Skipping.');
      return;
    }

    console.log('Seeding Database for Quick Solutions For U...');

    // 1. Admin User & Customer User
    const adminPassword = await bcrypt.hash('Admin@12345', 10);
    const userPassword = await bcrypt.hash('Customer@123', 10);

    await User.deleteMany({});
    await User.create({
      name: 'Quick Solutions Admin',
      email: 'admin@quicksolutionsforu.in',
      password: adminPassword,
      phone: '+91 98765 43210',
      role: 'admin',
      addresses: [
        {
          fullName: 'Quick Solutions Head Office',
          phone: '+91 98765 43210',
          addressLine: 'Plot 42, Tech Park, Main Ring Road',
          landmark: 'Near Metro Pillar 120',
          city: 'New Delhi',
          state: 'Delhi',
          pincode: '110001',
          isDefault: true,
        },
      ],
    });

    await User.create({
      name: 'Rahul Sharma',
      email: 'customer@example.com',
      password: userPassword,
      phone: '+91 99887 76655',
      role: 'customer',
      addresses: [
        {
          fullName: 'Rahul Sharma',
          phone: '+91 99887 76655',
          addressLine: 'B-402, Sunshine Heights, Sector 62',
          city: 'Noida',
          state: 'Uttar Pradesh',
          pincode: '201301',
          isDefault: true,
        },
      ],
    });

    // 2. Hierarchical Categories
    await Category.deleteMany({});
    const catMap = await insertTreeNodes(INITIAL_CATEGORY_TREE);

    // 3. Products (using categoryId pointing to leaf categories)
    await Product.deleteMany({});
    await Product.create([
      {
        name: 'CP Plus 5MP Smart Full-Color Night Vision Bullet Camera',
        slug: 'cp-plus-5mp-smart-full-color-bullet-camera',
        SKU: 'CP-UNC-TA50L2-V2',
        categoryId: catMap['cp-plus-cameras']._id,
        brand: 'CP Plus',
        mrp: 4500,
        sellingPrice: 2850,
        discount: 36,
        gst: 18,
        hsn: '85258090',
        stock: 35,
        lowStockThreshold: 5,
        images: [
          'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=800&auto=format&fit=crop&q=80',
          'https://images.unsplash.com/photo-1580894732444-8ecded7900cd?w=800&auto=format&fit=crop&q=80',
        ],
        shortDescription: '5MP HD lens, 30m Full Color warm light night vision, IP67 weatherproof outdoor bullet camera.',
        description:
          'CP Plus Guard-Plus series offers 5MP crystal-clear video clarity with dual-light full-color night vision. Features built-in microphone for audio recording and motion detection alert technology.',
        specifications: {
          Resolution: '5 Megapixel (2880 x 1620)',
          'Lens Type': '3.6mm Fixed Lens',
          'Night Vision': 'Full Color Warm Light up to 30 Meters',
          Weatherproof: 'IP67 Rated Metal Housing',
          Audio: 'Built-in High Sensitivity Mic',
        },
        features: [
          '5MP High Definition Resolution',
          '24/7 Full-Color Night Vision',
          'Weatherproof IP67 Metal Body',
          'Smart Motion Human Detection',
        ],
        warranty: '2 Years Manufacturer Warranty',
        featured: true,
        bestSeller: true,
        averageRating: 4.8,
        numOfReviews: 24,
      },
      {
        name: 'Hikvision AcuSense 4MP ColorVu Outdoor Dome IP Camera',
        slug: 'hikvision-acusense-4mp-colorvu-dome-camera',
        SKU: 'DS-2CD2147G2-USU',
        categoryId: catMap['hikvision-cameras']._id,
        brand: 'Hikvision',
        mrp: 6800,
        sellingPrice: 4299,
        discount: 37,
        gst: 18,
        hsn: '85258090',
        stock: 18,
        lowStockThreshold: 4,
        images: [
          'https://images.unsplash.com/photo-1580894732444-8ecded7900cd?w=800&auto=format&fit=crop&q=80',
        ],
        shortDescription: 'ColorVu 24/7 vivid color imaging, AcuSense AI false alarm reduction for humans & vehicles.',
        description:
          'Hikvision ColorVu technology provides 24/7 vivid colorful images with F1.0 advanced lenses and high performance sensors. AcuSense AI classifies human and vehicle targets from other moving objects.',
        specifications: {
          Resolution: '4 Megapixel (2688 × 1520)',
          Aperture: 'F1.0 Super-Aperture Lens',
          Technology: 'Hikvision AcuSense AI & ColorVu',
          Audio: 'Built-in Mic with Noise Filter',
        },
        features: [
          'F1.0 Super Aperture for Ultra Low-Light',
          'AI Deep Learning Human & Vehicle Classification',
          'H.265+ Video Compression Format',
        ],
        warranty: '2 Years Replacement Warranty',
        featured: true,
        bestSeller: true,
        averageRating: 4.9,
        numOfReviews: 41,
      },
      {
        name: 'CP Plus 8 Channel 1080P Full HD DVR (Digital Video Recorder)',
        slug: 'cp-plus-8-channel-1080p-full-hd-dvr',
        SKU: 'CP-UVR-0801E1-CS',
        categoryId: catMap['cp-plus-dvr-nvr']._id,
        brand: 'CP Plus',
        mrp: 5500,
        sellingPrice: 3499,
        discount: 36,
        gst: 18,
        hsn: '85219090',
        stock: 12,
        lowStockThreshold: 3,
        images: [
          'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=800&auto=format&fit=crop&q=80',
        ],
        shortDescription: 'Supports up to 8 BNC cameras + 4 IP cameras, H.265+ encoding, 1 SATA port up to 10TB.',
        description:
          'CP Plus 8-Channel DVR supports HDCVI/AHD/TVI/CVBS/IP auto-detection input. Easily connect to mobile app (gCMOB) for live viewing anywhere in the world.',
        specifications: {
          Channels: '8 Channel BNC + 4 Channel IP',
          'Storage Support': '1 SATA Port up to 10TB HDD',
          Output: 'HDMI & VGA Simultaneous Output',
          MobileApp: 'gCMOB (Android & iOS)',
        },
        features: [
          'H.265+ Dual-stream video compression',
          'Support HDCVI/AHD/TVI/CVBS/IP video inputs',
          'Long transmission distance over coax cable',
        ],
        warranty: '2 Years Warranty',
        featured: false,
        bestSeller: true,
        averageRating: 4.7,
        numOfReviews: 19,
      },
      {
        name: 'Aqua Fresh Grand 14-Stage RO + UV + UF + Copper Alkaline Water Purifier',
        slug: 'aqua-fresh-grand-14-stage-ro-purifier',
        SKU: 'AF-GRAND-COPPER-RO',
        categoryId: catMap['ro-purifiers']._id,
        brand: 'Aqua Fresh',
        mrp: 14500,
        sellingPrice: 6999,
        discount: 51,
        gst: 18,
        hsn: '84212190',
        stock: 22,
        lowStockThreshold: 5,
        images: [
          'https://images.unsplash.com/photo-1527661591475-527312dd65f5?w=800&auto=format&fit=crop&q=80',
        ],
        shortDescription: '12 Liter Storage Capacity, Active Copper Alkaline mineral charger, 100 GPD High-Flow Booster Pump.',
        description:
          'Fully automated 14-stage purification process removes TDS up to 2000 ppm. Infuses active copper ions and essential minerals for healthy alkaline drinking water.',
        specifications: {
          Capacity: '12 Liters Transparent Tank',
          Purification: 'RO + UV + UF + TDS Controller + Active Copper Filter',
          'TDS Limit': 'Suitable for borewell, tanker & municipal tap water up to 2000 ppm',
          'Purification Rate': 'Up to 15 Liters per hour',
        },
        features: [
          'Active Copper Alkaline Mineral infusion',
          'Auto shut-off when tank is full',
          'Food grade ABS unbreakable transparent body',
          'Includes Free Installation Kit & Sediment pre-filter',
        ],
        warranty: '1 Year Full Electrical Component Warranty',
        featured: true,
        bestSeller: true,
        averageRating: 4.8,
        numOfReviews: 53,
      },
      {
        name: 'Luminous 3KW On-Grid Solar Inverter with Wi-Fi Monitoring',
        slug: 'luminous-3kw-on-grid-solar-inverter',
        SKU: 'LUM-3KW-ONGRID',
        categoryId: catMap['ups-inverters']._id,
        brand: 'Luminous',
        mrp: 42000,
        sellingPrice: 32999,
        discount: 21,
        gst: 12,
        hsn: '85044090',
        stock: 15,
        lowStockThreshold: 3,
        images: [
          'https://images.unsplash.com/photo-1559302504-64aae6ca6b6d?w=800&auto=format&fit=crop&q=80',
        ],
        shortDescription: '3KW single-phase grid-tied solar inverter with built-in Wi-Fi for real-time generation monitoring via app.',
        description:
          'Luminous NXI 3KW On-Grid Solar Inverter converts DC power from solar panels to AC for home use with net-metering support. Features dual MPPT tracking, IP65 outdoor rating, and built-in Wi-Fi.',
        specifications: {
          'Rated Power': '3 KW',
          'Input Voltage Range': '80V – 500V DC',
          'MPPT Channels': '2 MPPT with 1 string each',
          Efficiency: '97.6% Peak',
          Protection: 'IP65 Outdoor Rated',
        },
        features: [
          'Dual MPPT for maximum energy harvest',
          'Net metering compatible — sell excess power to grid',
          'IP65 weatherproof for outdoor installation',
        ],
        warranty: '5 Years Comprehensive Warranty',
        featured: true,
        bestSeller: false,
        averageRating: 4.7,
        numOfReviews: 18,
      },
    ]);

    // 4. Coupons
    await Coupon.deleteMany({});
    await Coupon.create([
      {
        code: 'WELCOME10',
        discountType: 'percentage',
        discountValue: 10,
        minOrderValue: 1500,
        maxDiscountAmount: 500,
        expiryDate: new Date('2027-12-31'),
        isActive: true,
      },
      {
        code: 'QUICK500',
        discountType: 'flat',
        discountValue: 500,
        minOrderValue: 5000,
        expiryDate: new Date('2027-12-31'),
        isActive: true,
      },
    ]);

    console.log('Database Seeding Completed Successfully!');
  } catch (error) {
    console.error('Database Seeding Error:', error);
  }
};

/**
 * Ensures initial hierarchical categories exist and migrates legacy flat category/product schemas safely
 * without overwriting admin customizations on subsequent restarts.
 */
export const syncCategoryHierarchy = async () => {
  try {
    // 1. Normalize any legacy Category fields (string image -> { url, publicId }, status -> active)
    const existingCats = await Category.find().lean();
    for (const c of existingCats) {
      const needsImageNorm = typeof (c as any).image === 'string' || !(c as any).image;
      const needsActiveSync = (c as any).active === undefined;
      const needsParentSync = (c as any).parentId === undefined;

      if (needsImageNorm || needsActiveSync || needsParentSync) {
        const active = (c as any).active !== undefined ? Boolean((c as any).active) : (c as any).status !== 'inactive';
        await Category.updateOne(
          { _id: c._id },
          {
            $set: {
              image: normalizeCategoryImage((c as any).image),
              active,
              status: active ? 'active' : 'inactive',
              parentId: (c as any).parentId ?? null,
              sortOrder: typeof (c as any).sortOrder === 'number' ? (c as any).sortOrder : 0,
            },
          }
        );
      }
    }

    // 2. Migrate any legacy products using `category` field -> `categoryId` (and unset `subcategory`/`category`)
    const legacyProducts = await Product.collection
      .find({
        $or: [{ categoryId: { $exists: false } }, { categoryId: null }],
        category: { $exists: true },
      })
      .toArray();

    if (legacyProducts.length > 0) {
      for (const lp of legacyProducts) {
        await Product.collection.updateOne(
          { _id: lp._id },
          {
            $set: { categoryId: lp.category },
            $unset: { category: '', subcategory: '' },
          }
        );
      }
      console.log(`[Categories] Migrated ${legacyProducts.length} product(s) to categoryId.`);
    }

    // 3. Seed hierarchical tree if no hierarchical categories exist yet
    const hasHierarchy = await Category.exists({
      $or: [{ slug: 'cctv-camera' }, { parentId: { $ne: null } }],
    });

    if (!hasHierarchy) {
      console.log('[Categories] Seeding initial Quick Solutions hierarchical category tree...');
      const catMap = await insertTreeNodes(INITIAL_CATEGORY_TREE);

      // Remap products from old 6 flat seed categories if present
      const legacySlugMap: Record<string, string> = {
        'cctv-security': 'cctv-camera',
        'dvr-nvr-systems': 'cp-plus-dvr-nvr',
        'water-purifiers-ro': 'ro-purifiers',
        'accessories': 'ro-spares',
        'installation-services': 'cctv-camera',
        'solar-panels': 'ups-inverters',
      };

      for (const [oldSlug, newSlug] of Object.entries(legacySlugMap)) {
        const oldCat = await Category.findOne({ slug: oldSlug }).lean();
        if (oldCat && catMap[newSlug]) {
          // Smart brand-aware remapping for CCTV cameras/DVRs
          if (oldSlug === 'cctv-security') {
            await Product.updateMany(
              { $or: [{ categoryId: oldCat._id }, { category: oldCat._id }], brand: /hikvision/i },
              { $set: { categoryId: catMap['hikvision-cameras']._id } }
            );
            await Product.updateMany(
              { $or: [{ categoryId: oldCat._id }, { category: oldCat._id }], brand: /cp\s*plus/i },
              { $set: { categoryId: catMap['cp-plus-cameras']._id } }
            );
            await Product.updateMany(
              { $or: [{ categoryId: oldCat._id }, { category: oldCat._id }], brand: /dahua/i },
              { $set: { categoryId: catMap['dahua-cameras']._id } }
            );
            await Product.updateMany(
              { $or: [{ categoryId: oldCat._id }, { category: oldCat._id }], brand: /unv/i },
              { $set: { categoryId: catMap['unv-cameras']._id } }
            );
          }

          await Product.updateMany(
            { $or: [{ categoryId: oldCat._id }, { category: oldCat._id }] },
            { $set: { categoryId: catMap[newSlug]._id }, $unset: { category: '', subcategory: '' } }
          );

          // Remove old flat placeholder category now that products are mapped
          await Category.deleteOne({ _id: oldCat._id });
        }
      }

      console.log('[Categories] Initial category hierarchy seeded successfully.');
    }
  } catch (err) {
    console.error('[Categories] Sync error:', err);
  }
};
