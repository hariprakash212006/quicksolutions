import mongoose, { Schema, Document } from 'mongoose';

export interface IImageAsset extends Document {
  hash: string;
  url: string;
  publicId: string;
  mimeType: string;
  width?: number;
  height?: number;
  size?: number;
  createdAt: Date;
  updatedAt: Date;
}

const ImageAssetSchema: Schema = new Schema(
  {
    hash: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
    publicId: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
      default: 'image/webp',
    },
    width: { type: Number },
    height: { type: Number },
    size: { type: Number },
  },
  { timestamps: true }
);

export default mongoose.model<IImageAsset>('ImageAsset', ImageAssetSchema);
