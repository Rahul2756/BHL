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
  alignmentDistanceM?: number | null;
  detectedChainageM?: number | null;
  detectedChainageText?: string | null;
  chainageDifferenceM?: number | null;
  chainageDifferenceDirection?: 'INSIDE_STRETCH' | 'BEFORE_START' | 'AFTER_END' | null;
  stretchDistanceM?: number | null;
  belongsToAssignedAlignment?: boolean | null;
  withinSelectedStretch?: boolean | null;
  verificationResult:
    | 'VERIFIED'
    | 'REJECTED'
    | 'PENDING_ALIGNMENT'
    | 'OUT_OF_RANGE_TESTING_ONLY';
  verificationNote?: string;
  verifiedAt: Date;
  captureSource: 'LIVE_CAMERA';
  isTestingBypass?: boolean;
}

export interface IWorkPhoto {
  _id: mongoose.Types.ObjectId;
  projectId?: mongoose.Types.ObjectId | null;
  workEntryId: mongoose.Types.ObjectId;
  photoType: 'BEFORE' | 'AFTER';
  uploadStatus: 'UPLOADED' | 'NOT_AVAILABLE';
  storageProvider?: 'LOCAL' | 'CLOUDINARY' | 'S3' | 'GCS' | 'AZURE' | null;
  storageKey?: string | null;
  url?: string | null;
  cloudinaryPublicId?: string | null;
  cloudinarySecureUrl?: string | null;
  cloudinaryFormat?: string | null;
  cloudinaryAssetId?: string | null;
  cloudinaryResourceType?: string | null;
  cloudinaryDeliveryType?: 'authenticated' | 'upload' | 'private' | null;
  cloudinaryVersion?: number | null;
  cloudinaryFolder?: string | null;
  contentSha256?: string | null;
  migratedFromLocalKey?: string | null;
  migratedAt?: Date | null;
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
    alignmentDistanceM: { type: Number, default: null, min: 0 },
    detectedChainageM: { type: Number, default: null },
    detectedChainageText: { type: String, default: null, trim: true },
    chainageDifferenceM: { type: Number, default: null, min: 0 },
    chainageDifferenceDirection: {
      type: String,
      default: null,
      enum: ['INSIDE_STRETCH', 'BEFORE_START', 'AFTER_END', null],
    },
    stretchDistanceM: { type: Number, default: null, min: 0 },
    belongsToAssignedAlignment: { type: Boolean, default: null },
    withinSelectedStretch: { type: Boolean, default: null },
    verificationResult: {
      type: String,
      required: true,
      enum: ['VERIFIED', 'REJECTED', 'PENDING_ALIGNMENT', 'OUT_OF_RANGE_TESTING_ONLY'],
    },
    verificationNote: { type: String, default: '' },
    verifiedAt: { type: Date, required: true },
    captureSource: { type: String, required: true, enum: ['LIVE_CAMERA'], default: 'LIVE_CAMERA' },
    isTestingBypass: { type: Boolean, default: false },
  },
  { _id: false }
);

const WorkPhotoSchema = new Schema<IWorkPhoto>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Project',
      default: null,
      index: true,
    },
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
      enum: ['LOCAL', 'CLOUDINARY', 'S3', 'GCS', 'AZURE'],
      default: null,
    },
    storageKey: { type: String, default: null, trim: true },
    url: { type: String, default: null, trim: true },
    cloudinaryPublicId: { type: String, default: undefined, trim: true },
    cloudinarySecureUrl: { type: String, default: null, trim: true },
    cloudinaryFormat: { type: String, default: null, trim: true },
    cloudinaryAssetId: { type: String, default: null, trim: true },
    cloudinaryResourceType: { type: String, default: null, trim: true },
    cloudinaryDeliveryType: {
      type: String,
      enum: ['authenticated', 'upload', 'private', null],
      default: null,
    },
    cloudinaryVersion: { type: Number, default: null },
    cloudinaryFolder: { type: String, default: null, trim: true },
    contentSha256: { type: String, default: null, trim: true, index: true },
    migratedFromLocalKey: { type: String, default: null, trim: true },
    migratedAt: { type: Date, default: null },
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
WorkPhotoSchema.index(
  { cloudinaryPublicId: 1 },
  {
    unique: true,
    partialFilterExpression: { cloudinaryPublicId: { $type: 'string' } },
  }
);
WorkPhotoSchema.index({ workEntryId: 1, photoType: 1, contentSha256: 1 });

export const WorkPhoto: Model<IWorkPhoto> =
  mongoose.models.WorkPhoto || mongoose.model<IWorkPhoto>('WorkPhoto', WorkPhotoSchema);
