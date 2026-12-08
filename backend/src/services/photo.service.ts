import mongoose from 'mongoose';
import {
  WorkPhoto,
  IWorkPhoto,
  WorkPhotoDocument,
  ALLOWED_PHOTO_MIME_TYPES,
  MAX_PHOTO_SIZE_BYTES,
  DailyWorkEntry,
  Activity,
} from '../models';
import { AuthUserPayload } from '../middleware/auth.middleware';
import { storageAdapter } from '../storage/localStorage';
import { verifyGpsAgainstChainageRange } from '../utils/chainageGpsVerifier';

export interface PhotoVerificationStatus {
  isVerified: boolean;
  before: {
    isSatisfied: boolean;
    hasUploadedPhotos: boolean;
    uploadedCount: number;
    hasUnavailableReason: boolean;
    unavailableReason: string | null;
  };
  after: {
    isSatisfied: boolean;
    hasUploadedPhotos: boolean;
    uploadedCount: number;
    hasUnavailableReason: boolean;
    unavailableReason: string | null;
  };
}

export class PhotoService {
  public static async resolveAndAuthorizeEntry(user: AuthUserPayload, workEntryId: string) {
    if (!mongoose.Types.ObjectId.isValid(workEntryId)) {
      const err = new Error('Invalid work entry ID.');
      (err as any).statusCode = 400;
      throw err;
    }

    const entry = await DailyWorkEntry.findById(workEntryId).exec();
    if (!entry || entry.isDeleted) {
      const err = new Error('Work entry not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (user.role === 'team_lead' && entry.teamLeadId.toString() !== user.id) {
      const err = new Error('Forbidden: You can only access photos for your own entries.');
      (err as any).statusCode = 403;
      throw err;
    }

    return entry;
  }

  public static async getVerificationStatus(
    workEntryId: string | mongoose.Types.ObjectId
  ): Promise<PhotoVerificationStatus> {
    const photos = await WorkPhoto.find({ workEntryId }).exec();

    const beforeUploaded = photos.filter(
      (p) => p.photoType === 'BEFORE' && p.uploadStatus === 'UPLOADED'
    );
    const beforeUnavailable = photos.find(
      (p) =>
        p.photoType === 'BEFORE' &&
        p.uploadStatus === 'NOT_AVAILABLE' &&
        typeof p.unavailableReason === 'string' &&
        p.unavailableReason.trim().length >= 3
    );

    const afterUploaded = photos.filter(
      (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
    );
    const afterUnavailable = photos.find(
      (p) =>
        p.photoType === 'AFTER' &&
        p.uploadStatus === 'NOT_AVAILABLE' &&
        typeof p.unavailableReason === 'string' &&
        p.unavailableReason.trim().length >= 3
    );

    const isBeforeSatisfied = beforeUploaded.length > 0 || !!beforeUnavailable;
    const isAfterSatisfied = afterUploaded.length > 0 || !!afterUnavailable;

    return {
      isVerified: isBeforeSatisfied && isAfterSatisfied,
      before: {
        isSatisfied: isBeforeSatisfied,
        hasUploadedPhotos: beforeUploaded.length > 0,
        uploadedCount: beforeUploaded.length,
        hasUnavailableReason: !!beforeUnavailable,
        unavailableReason: beforeUnavailable?.unavailableReason || null,
      },
      after: {
        isSatisfied: isAfterSatisfied,
        hasUploadedPhotos: afterUploaded.length > 0,
        uploadedCount: afterUploaded.length,
        hasUnavailableReason: !!afterUnavailable,
        unavailableReason: afterUnavailable?.unavailableReason || null,
      },
    };
  }

  public static async uploadPhotos(
    user: AuthUserPayload,
    workEntryId: string,
    photoType: 'BEFORE' | 'AFTER',
    files: Express.Multer.File[],
    metadata?: {
      capturedAt?: Date;
      latitude?: number;
      longitude?: number;
      accuracyM?: number;
      evidenceCategory?: string;
      evidenceDescription?: string;
      captureSource?: string;
    }
  ): Promise<{ photos: WorkPhotoDocument[]; verificationStatus: PhotoVerificationStatus }> {
    const entry = await this.resolveAndAuthorizeEntry(user, workEntryId);

    if (!['BEFORE', 'AFTER'].includes(photoType)) {
      const err = new Error('photoType must be BEFORE or AFTER.');
      (err as any).statusCode = 400;
      throw err;
    }

    if (!Array.isArray(files) || files.length === 0) {
      const err = new Error('At least one photo file is required.');
      (err as any).statusCode = 400;
      throw err;
    }

    // Validate evidence category against activity master
    const activity = await Activity.findById(entry.activityId).lean();
    const allowedCats = activity?.evidenceCategories?.length
      ? activity.evidenceCategories
      : ['Work Execution', 'Quality Checking', 'Other'];
    const evidenceCategory = metadata?.evidenceCategory?.trim();
    if (!evidenceCategory || !allowedCats.includes(evidenceCategory)) {
      const err = new Error(
        `Select a valid evidence category (${allowedCats.join(', ')}).`
      );
      (err as any).statusCode = 400;
      throw err;
    }
    if (
      evidenceCategory === 'Other' &&
      (!metadata?.evidenceDescription || metadata.evidenceDescription.trim().length < 3)
    ) {
      const err = new Error('Provide an evidence description (min 3 characters) when selecting "Other".');
      (err as any).statusCode = 400;
      throw err;
    }

    for (const file of files) {
      const normMime = file.mimetype.toLowerCase();
      if (!ALLOWED_PHOTO_MIME_TYPES.includes(normMime)) {
        const err = new Error(`Unsupported file format (${file.mimetype}). Use JPEG, PNG, or WebP.`);
        (err as any).statusCode = 400;
        throw err;
      }
      if (file.size > MAX_PHOTO_SIZE_BYTES) {
        const err = new Error(`Photo "${file.originalname}" exceeds the 15 MB size limit.`);
        (err as any).statusCode = 400;
        throw err;
      }
    }

    // Enforce live camera capture only (reject gallery/manual file picks)
    if (metadata?.captureSource !== 'LIVE_CAMERA') {
      const err = new Error(
        'Only live camera photos are permitted. Selecting existing gallery images is not allowed.'
      );
      (err as any).statusCode = 400;
      (err as any).code = 'LIVE_CAMERA_REQUIRED';
      throw err;
    }

    if (
      typeof metadata?.latitude !== 'number' ||
      !Number.isFinite(metadata.latitude) ||
      typeof metadata?.longitude !== 'number' ||
      !Number.isFinite(metadata.longitude)
    ) {
      const err = new Error(
        'Live GPS coordinates are required. Enable device location permission and capture again.'
      );
      (err as any).statusCode = 400;
      (err as any).code = 'GPS_REQUIRED';
      throw err;
    }

    const fromChM =
      photoType === 'BEFORE'
        ? Number(entry.plannedFromChainageM ?? entry.fromChainageM)
        : Number(entry.actualFromChainageM ?? entry.fromChainageM);
    const toChM =
      photoType === 'BEFORE'
        ? Number(entry.plannedToChainageM ?? entry.toChainageM)
        : Number(entry.actualToChainageM ?? entry.toChainageM);

    const gpsCheck = verifyGpsAgainstChainageRange({
      latitude: metadata.latitude,
      longitude: metadata.longitude,
      accuracyM: metadata.accuracyM ?? null,
      fromChainageM: fromChM,
      toChainageM: toChM,
    });

    if (
      gpsCheck.status === 'INVALID_INPUT' ||
      gpsCheck.status === 'GPS_UNCERTAIN' ||
      gpsCheck.status === 'REJECTED_OUTSIDE_RANGE'
    ) {
      const err = new Error(gpsCheck.message);
      (err as any).statusCode = gpsCheck.status === 'REJECTED_OUTSIDE_RANGE' ? 422 : 400;
      (err as any).code = gpsCheck.status;
      (err as any).verification = gpsCheck;
      throw err;
    }

    // Either VERIFIED (BFHL alignment present & within threshold) or PENDING_ALIGNMENT (no BFHL alignment file yet)
    const verificationResult: 'VERIFIED' | 'PENDING_ALIGNMENT' =
      gpsCheck.status === 'VERIFIED' ? 'VERIFIED' : 'PENDING_ALIGNMENT';

    const writtenKeys: string[] = [];
    const docs: Partial<IWorkPhoto>[] = [];
    const verifiedAt = new Date();

    try {
      const subfolder = `${entry._id.toString()}/${photoType.toLowerCase()}`;
      for (const file of files) {
        const stored = await storageAdapter.save(
          file.buffer,
          file.originalname,
          file.mimetype.toLowerCase(),
          subfolder
        );
        writtenKeys.push(stored.storageKey);

        docs.push({
          workEntryId: entry._id,
          photoType,
          uploadStatus: 'UPLOADED',
          storageProvider: 'LOCAL',
          storageKey: stored.storageKey,
          url: `/api/work-entries/${entry._id.toString()}/photos/file/${encodeURIComponent(stored.storageKey)}`,
          originalFileName: stored.originalFileName,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
          capturedAt: metadata?.capturedAt || verifiedAt,
          gpsLocation: {
            latitude: metadata.latitude,
            longitude: metadata.longitude,
            accuracyM: metadata.accuracyM ?? null,
          },
          gpsVerification: {
            enteredFromChainageM: gpsCheck.enteredFromChainageM,
            enteredToChainageM: gpsCheck.enteredToChainageM,
            matchedChainageM: gpsCheck.matchedChainageM,
            matchedChainageText: gpsCheck.matchedChainageText,
            workRangeText: gpsCheck.workRangeText,
            distanceFromAlignmentM: gpsCheck.distanceM,
            verificationResult,
            verificationNote: gpsCheck.message,
            verifiedAt,
            captureSource: 'LIVE_CAMERA',
          },
          evidenceCategory,
          evidenceDescription:
            evidenceCategory === 'Other' ? metadata?.evidenceDescription?.trim() || null : null,
          uploadedById: new mongoose.Types.ObjectId(user.id),
        });
      }

      const created = (await WorkPhoto.insertMany(docs)) as unknown as WorkPhotoDocument[];
      const verificationStatus = await this.getVerificationStatus(entry._id);

      return { photos: created, verificationStatus };
    } catch (error) {
      await Promise.all(writtenKeys.map((k) => storageAdapter.delete(k)));
      throw error;
    }
  }

  public static async submitUnavailableReason(
    user: AuthUserPayload,
    workEntryId: string,
    photoType: 'BEFORE' | 'AFTER',
    reason: string,
    notes?: string
  ) {
    const entry = await this.resolveAndAuthorizeEntry(user, workEntryId);

    if (!['BEFORE', 'AFTER'].includes(photoType)) {
      const err = new Error('photoType must be BEFORE or AFTER.');
      (err as any).statusCode = 400;
      throw err;
    }

    if (typeof reason !== 'string' || reason.trim().length < 3) {
      const err = new Error('Unavailable reason must be at least 3 characters.');
      (err as any).statusCode = 400;
      throw err;
    }

    let record = await WorkPhoto.findOne({
      workEntryId: entry._id,
      photoType,
      uploadStatus: 'NOT_AVAILABLE',
    }).exec();

    if (record) {
      record.unavailableReason = reason.trim();
      record.unavailableNotes = typeof notes === 'string' ? notes.trim() : '';
      record.uploadedById = new mongoose.Types.ObjectId(user.id);
      await record.save();
    } else {
      record = await WorkPhoto.create({
        workEntryId: entry._id,
        photoType,
        uploadStatus: 'NOT_AVAILABLE',
        unavailableReason: reason.trim(),
        unavailableNotes: typeof notes === 'string' ? notes.trim() : '',
        uploadedById: new mongoose.Types.ObjectId(user.id),
      });
    }

    const verificationStatus = await this.getVerificationStatus(entry._id);
    return { photo: record, verificationStatus };
  }

  public static async listPhotos(user: AuthUserPayload, workEntryId: string) {
    const entry = await this.resolveAndAuthorizeEntry(user, workEntryId);
    const [photos, verificationStatus] = await Promise.all([
      WorkPhoto.find({ workEntryId: entry._id })
        .populate('uploadedById', 'fullName username email role')
        .sort({ photoType: 1, createdAt: 1 })
        .exec(),
      this.getVerificationStatus(entry._id),
    ]);

    return { workEntryId: entry._id.toString(), photos, verificationStatus };
  }

  public static async getPhotoFile(
    user: AuthUserPayload,
    workEntryId: string,
    storageKey: string
  ) {
    const entry = await this.resolveAndAuthorizeEntry(user, workEntryId);
    const photo = await WorkPhoto.findOne({
      workEntryId: entry._id,
      storageKey,
      uploadStatus: 'UPLOADED',
    }).exec();

    if (!photo || !photo.storageKey) {
      const err = new Error('Photo not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const absolutePath = storageAdapter.getAbsoluteFilePath(photo.storageKey);
    const exists = await storageAdapter.exists(photo.storageKey);
    if (!exists) {
      const err = new Error('Photo file not found on storage.');
      (err as any).statusCode = 404;
      throw err;
    }

    return { absolutePath, mimeType: photo.mimeType || 'image/jpeg' };
  }
}
