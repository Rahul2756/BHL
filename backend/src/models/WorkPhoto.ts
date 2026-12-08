import mongoose, { Schema, Document, Model } from 'mongoose';

export const MAX_PHOTO_SIZE_BYTES = 15 * 1024 * 1024;
export const ALLOWED_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export interface IPhotoGpsLocation {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
}

export interface IPhotoGpsVerification {
  enteredFromChainageM: number;
  enteredToChainageM: number;
  matchedChainageM?: number | null;
  matchedChainageText?: string | null;
  workRangeText: string;
  distanceFromAlignmentM?: number | null;
  verificationResult: 'VERIFIED' | 'REJECTED' | 'PENDING_ALIGNMENT';
  verificationNote?: string;
  verifiedAt: Date;
  captureSource: 'LIVE_CAMERA';
}

export interface IWorkPhoto {
  _id: mongoose.Types.ObjectId;
  workEntryId: mongoose.Types.ObjectId;
  photoType: 'BEFORE' | 'AFTER';
  uploadStatus: 'UPLOADED' | 'NOT_AVAILABLE';
  storageProvider?: 'LOCAL' | 'S3' | 'GCS' | 'AZURE' | null;
  storageKey?: string | null;
  url?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  capturedAt?: Date | null;
  gpsLocation?: IPhotoGpsLocation | null;
  gpsVerification?: IPhotoGpsVerification | null;
  evidenceCategory?: string | null;
  evidenceDescription?: string | null;
  unavailableReason?: string | null;
  unavailableNotes?: string;
  uploadedById: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type WorkPhotoDocument = Document<unknown, object, IWorkPhoto> & IWorkPhoto;

const PhotoGpsLocationSchema = new Schema<IPhotoGpsLocation>(
  {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    accuracyM: { type: Number, default: null, min: 0 },
  },
  { _id: false }
);

const PhotoGpsVerificationSchema = new Schema<IPhotoGpsVerification>(
  {
    enteredFromChainageM: { type: Number, required: true },
    enteredToChainageM: { type: Number, required: true },
    matchedChainageM: { type: Number, default: null },
    matchedChainageText: { type: String, default: null, trim: true },
    workRangeText: { type: String, required: true, trim: true },
    distanceFromAlignmentM: { type: Number, default: null, min: 0 },
    verificationResult: {
      type: String,
      required: true,
      enum: ['VERIFIED', 'REJECTED', 'PENDING_ALIGNMENT'],
    },
    verificationNote: { type: String, default: '' },
    verifiedAt: { type: Date, required: true },
    captureSource: { type: String, required: true, enum: ['LIVE_CAMERA'], default: 'LIVE_CAMERA' },
  },
  { _id: false }
);

const WorkPhotoSchema = new Schema<IWorkPhoto>(
  {
    workEntryId: {
      type: Schema.Types.ObjectId,
      ref: 'DailyWorkEntry',
      required: true,
      index: true,
    },
    photoType: {
      type: String,
      required: true,
      enum: ['BEFORE', 'AFTER'],
    },
    uploadStatus: {
      type: String,
      required: true,
      enum: ['UPLOADED', 'NOT_AVAILABLE'],
      default: 'UPLOADED',
    },
    storageProvider: {
      type: String,
      enum: ['LOCAL', 'S3', 'GCS', 'AZURE'],
      default: null,
    },
    storageKey: { type: String, default: null, trim: true },
    url: { type: String, default: null, trim: true },
    originalFileName: { type: String, default: null, trim: true },
    mimeType: { type: String, default: null, trim: true },
    fileSizeBytes: { type: Number, default: null },
    capturedAt: { type: Date, default: null },
    gpsLocation: { type: PhotoGpsLocationSchema, default: null },
    gpsVerification: { type: PhotoGpsVerificationSchema, default: null },
    evidenceCategory: { type: String, default: null, trim: true },
    evidenceDescription: { type: String, default: null, trim: true, maxlength: 500 },
    unavailableReason: { type: String, default: null, trim: true },
    unavailableNotes: { type: String, default: '', trim: true, maxlength: 500 },
    uploadedById: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  {
    timestamps: true,
    collection: 'work_photos',
  }
);

WorkPhotoSchema.index({ workEntryId: 1, photoType: 1 });
WorkPhotoSchema.index({ uploadStatus: 1 });

export const WorkPhoto: Model<IWorkPhoto> =
  mongoose.models.WorkPhoto || mongoose.model<IWorkPhoto>('WorkPhoto', WorkPhotoSchema);
