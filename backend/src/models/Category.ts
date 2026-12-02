import mongoose, { Schema, Document } from 'mongoose';

export interface ICategoryImage {
  url: string;
  publicId: string;
}

export interface ICategory extends Document {
  name: string;
  slug: string;
  parentId: mongoose.Types.ObjectId | null;
  image: ICategoryImage;
  description?: string;
  sortOrder: number;
  active: boolean;
  status: 'active' | 'inactive';
  seoTitle?: string;
  seoDescription?: string;
  createdAt: Date;
  updatedAt: Date;
}

export function normalizeCategoryImage(img: unknown): ICategoryImage {
  if (!img) return { url: '', publicId: '' };
  if (typeof img === 'string') {
    return { url: img.trim(), publicId: '' };
  }
  if (typeof img === 'object') {
    const obj = img as { url?: unknown; publicId?: unknown };
    return {
      url: typeof obj.url === 'string' ? obj.url.trim() : '',
      publicId: typeof obj.publicId === 'string' ? obj.publicId.trim() : '',
    };
  }
  return { url: '', publicId: '' };
}

const CategorySchema: Schema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
    parentId: { type: Schema.Types.ObjectId, ref: 'Category', default: null, index: true },
    image: {
      type: Schema.Types.Mixed,
      default: () => ({ url: '', publicId: '' }),
    },
    description: { type: String, default: '', trim: true },
    sortOrder: { type: Number, default: 0, index: true },
    active: { type: Boolean, default: true, index: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    seoTitle: { type: String },
    seoDescription: { type: String },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, any>) => {
        ret.image = normalizeCategoryImage(ret.image);
        ret.parentId = ret.parentId ?? null;
        ret.active = ret.active !== undefined ? Boolean(ret.active) : ret.status !== 'inactive';
        ret.status = ret.active ? 'active' : 'inactive';
        ret.sortOrder = typeof ret.sortOrder === 'number' ? ret.sortOrder : 0;
        return ret;
      },
    },
  }
);

// Keep `active` and `status` synchronized and normalize `image`
CategorySchema.pre('validate', function (next) {
  const doc = this as any;
  if (doc.isModified('status') && !doc.isModified('active')) {
    doc.active = doc.status !== 'inactive';
  } else if (doc.isModified('active')) {
    doc.status = doc.active ? 'active' : 'inactive';
  } else if (doc.active === undefined) {
    doc.active = doc.status !== 'inactive';
    doc.status = doc.active ? 'active' : 'inactive';
  } else {
    doc.status = doc.active ? 'active' : 'inactive';
  }

  doc.image = normalizeCategoryImage(doc.image);
  if (doc.parentId === '') doc.parentId = null;
  next();
});

export default mongoose.model<ICategory>('Category', CategorySchema);
