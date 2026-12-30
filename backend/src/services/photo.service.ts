import crypto from 'crypto';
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
import { cloudinaryStorage } from '../storage/cloudinaryStorage';
import { verifyGpsAgainstChainageRange } from '../utils/chainageGpsVerifier';
import { config } from '../config/env';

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
    const beforeVerified = beforeUploaded.filter(
      (p) => p.gpsVerification?.verificationResult === 'VERIFIED'
    );

    const afterUploaded = photos.filter(
      (p) => p.photoType === 'AFTER' && p.uploadStatus === 'UPLOADED'
    );
    const afterVerified = afterUploaded.filter(
      (p) => p.gpsVerification?.verificationResult === 'VERIFIED'
    );

    const isBeforeSatisfied = beforeVerified.length > 0;
    const isAfterSatisfied = afterVerified.length > 0;

    return {
      isVerified: isBeforeSatisfied && isAfterSatisfied,
      before: {
        isSatisfied: isBeforeSatisfied,
        hasUploadedPhotos: beforeUploaded.length > 0,
        uploadedCount: beforeVerified.length,
        hasUnavailableReason: false,
        unavailableReason: null,
      },
      after: {
        isSatisfied: isAfterSatisfied,
        hasUploadedPhotos: afterUploaded.length > 0,
        uploadedCount: afterVerified.length,
        hasUnavailableReason: false,
        unavailableReason: null,
      },
    };
  }

  public static async assertStrictPhotosForCompletion(
    entry: {
      _id: mongoose.Types.ObjectId;
      plannedFromChainageM?: number | null;
      plannedToChainageM?: number | null;
      fromChainageM: number;
      toChainageM: number;
    },
    actualFromChainageM: number,
    actualToChainageM: number
  ): Promise<void> {
    const photos = await WorkPhoto.find({
      workEntryId: entry._id,
      uploadStatus: 'UPLOADED',
    }).lean();

    const validateStage = (
      stage: 'BEFORE' | 'AFTER',
      fromM: number,
      toM: number,
      missingCode: string,
      missingPrefix: string
    ) => {
      const stagePhotos = photos.filter((p) => p.photoType === stage);
      if (stagePhotos.length === 0) {
        const err = new Error(
          `${missingPrefix}: Live camera photo with verified GPS (≤${config.gpsMaxDistanceM} m) is mandatory before submitting.`
        );
        (err as any).statusCode = 422;
        (err as any).code = missingCode;
        throw err;
      }

      const validPhoto = stagePhotos.find((p) => {
        if (p.gpsVerification?.captureSource !== 'LIVE_CAMERA') return false;
        if (p.gpsVerification?.verificationResult !== 'VERIFIED') return false;
        const lat = p.gpsLocation?.latitude;
        const lon = p.gpsLocation?.longitude;
        const acc = p.gpsLocation?.accuracyM;
        if (typeof lat !== 'number' || typeof lon !== 'number' || typeof acc !== 'number') {
          return false;
        }
        const recheck = verifyGpsAgainstChainageRange({
          latitude: lat,
          longitude: lon,
          accuracyM: acc,
          fromChainageM: fromM,
          toChainageM: toM,
        });
        return recheck.isVerified;
      });

      if (!validPhoto) {
        const firstPhoto = stagePhotos[0];
        const recheck =
          firstPhoto?.gpsLocation &&
          typeof firstPhoto.gpsLocation.latitude === 'number' &&
          typeof firstPhoto.gpsLocation.longitude === 'number'
            ? verifyGpsAgainstChainageRange({
                latitude: firstPhoto.gpsLocation.latitude,
                longitude: firstPhoto.gpsLocation.longitude,
                accuracyM: firstPhoto.gpsLocation.accuracyM ?? null,
                fromChainageM: fromM,
                toChainageM: toM,
              })
            : null;
        const reason =
          recheck && !recheck.isVerified
            ? recheck.message
            : `${missingPrefix}: Uploaded photo does not pass strict live camera and GPS verification.`;
        const err = new Error(reason);
        (err as any).statusCode = 422;
        (err as any).code = recheck?.status || missingCode;
        throw err;
      }
    };

    const plannedFrom = Number(entry.plannedFromChainageM ?? entry.fromChainageM);
    const plannedTo = Number(entry.plannedToChainageM ?? entry.toChainageM);

    validateStage(
      'BEFORE',
      plannedFrom,
      plannedTo,
      'BEFORE_WORK_PHOTO_REQUIRED',
      'BEFORE WORK PHOTO REQUIRED'
    );
    validateStage(
      'AFTER',
      actualFromChainageM,
      actualToChainageM,
      'AFTER_WORK_PHOTO_REQUIRED',
      'AFTER WORK PHOTO REQUIRED'
    );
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
      fromChainageM?: number;
      toChainageM?: number;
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
      if (!file.size || file.size <= 0) {
        const err = new Error('Uploaded photo file is empty.');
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
        'Only live camera photos are permitted. Selecting existing gallery or uploaded images is disabled.'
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
        'GPS PERMISSION DENIED: Live GPS coordinates are required. Enable location permission and capture again.'
      );
      (err as any).statusCode = 400;
      (err as any).code = 'GPS_REQUIRED';
      throw err;
    }

    const hasActiveFormRange =
      typeof metadata?.fromChainageM === 'number' &&
      typeof metadata?.toChainageM === 'number' &&
      Number.isFinite(metadata.fromChainageM) &&
      Number.isFinite(metadata.toChainageM) &&
      metadata.toChainageM > metadata.fromChainageM;

    const fromChM = hasActiveFormRange
      ? Math.round(metadata!.fromChainageM!)
      : photoType === 'BEFORE'
      ? Number(entry.plannedFromChainageM ?? entry.fromChainageM)
      : Number(entry.actualFromChainageM ?? entry.fromChainageM);
    const toChM = hasActiveFormRange
      ? Math.round(metadata!.toChainageM!)
      : photoType === 'BEFORE'
      ? Number(entry.plannedToChainageM ?? entry.toChainageM)
      : Number(entry.actualToChainageM ?? entry.toChainageM);

    const gpsCheck = verifyGpsAgainstChainageRange({
      latitude: metadata.latitude,
      longitude: metadata.longitude,
      accuracyM: metadata.accuracyM ?? null,
      fromChainageM: fromChM,
      toChainageM: toChM,
    });

    if (gpsCheck.status !== 'VERIFIED') {
      const err = new Error(gpsCheck.message);
      (err as any).statusCode =
        gpsCheck.status === 'REJECTED_OUTSIDE_RANGE' || gpsCheck.status === 'ALIGNMENT_UNAVAILABLE'
          ? 422
          : 400;
      (err as any).code = gpsCheck.status;
      (err as any).verification = gpsCheck;
      throw err;
    }

    const verificationResult: 'VERIFIED' = 'VERIFIED';
    const verificationNote = gpsCheck.message;

    const writtenLocalKeys: string[] = [];
    const uploadedCloudinaryAssets: { publicId: string; deliveryType: 'authenticated' | 'upload' | 'private' }[] = [];
    const docs: Partial<IWorkPhoto>[] = [];
    const verifiedAt = new Date();
    const useCloudinary = cloudinaryStorage.isConfigured();

    // Prevent duplicate photo uploads for the same entry & stage using SHA-256 content digest
    const fileHashes = files.map((file) =>
      crypto.createHash('sha256').update(file.buffer).digest('hex')
    );
    const seenBatch = new Set<string>();
    for (const h of fileHashes) {
      if (seenBatch.has(h)) {
        const err = new Error('Duplicate photo detected in upload batch.');
        (err as any).statusCode = 409;
        (err as any).code = 'DUPLICATE_PHOTO';
        throw err;
      }
      seenBatch.add(h);
    }

    const existingDuplicate = await WorkPhoto.findOne({
      workEntryId: entry._id,
      photoType,
      uploadStatus: 'UPLOADED',
      contentSha256: { $in: fileHashes },
    })
      .select('_id originalFileName')
      .lean();
    if (existingDuplicate) {
      const err = new Error(
        `Duplicate ${photoType} photo detected: this image was already uploaded for this work entry.`
      );
      (err as any).statusCode = 409;
      (err as any).code = 'DUPLICATE_PHOTO';
      throw err;
    }

    try {
      const subfolder = `${entry._id.toString()}/${photoType.toLowerCase()}`;
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const sha256 = fileHashes[idx];
        const normMime = file.mimetype.toLowerCase();

        if (useCloudinary) {
          const uploaded = await cloudinaryStorage.uploadWorkPhoto({
            buffer: file.buffer,
            originalFileName: file.originalname,
            mimeType: normMime,
            projectId: entry.projectId.toString(),
            workEntryId: entry._id.toString(),
            photoType,
          });
          uploadedCloudinaryAssets.push({
            publicId: uploaded.publicId,
            deliveryType: uploaded.deliveryType,
          });

          docs.push({
            projectId: entry.projectId,
            workEntryId: entry._id,
            photoType,
            uploadStatus: 'UPLOADED',
            storageProvider: 'CLOUDINARY',
            storageKey: uploaded.publicId,
            url: `/api/work-entries/${entry._id.toString()}/photos/file/${encodeURIComponent(uploaded.publicId)}`,
            cloudinaryPublicId: uploaded.publicId,
            cloudinarySecureUrl: uploaded.secureUrl,
            cloudinaryFormat: uploaded.format,
            cloudinaryAssetId: uploaded.assetId,
            cloudinaryResourceType: uploaded.resourceType,
            cloudinaryDeliveryType: uploaded.deliveryType,
            cloudinaryVersion: uploaded.version,
            cloudinaryFolder: uploaded.folder,
            contentSha256: sha256,
            originalFileName: uploaded.originalFileName,
            mimeType: uploaded.mimeType,
            fileSizeBytes: uploaded.fileSizeBytes,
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
              distanceFromAlignmentM: gpsCheck.alignmentDistanceM,
              alignmentDistanceM: gpsCheck.alignmentDistanceM,
              detectedChainageM: gpsCheck.detectedChainageM,
              detectedChainageText: gpsCheck.detectedChainageText,
              chainageDifferenceM: gpsCheck.chainageDifferenceM,
              chainageDifferenceDirection: gpsCheck.chainageDifferenceDirection,
              stretchDistanceM: gpsCheck.stretchDistanceM,
              belongsToAssignedAlignment: gpsCheck.belongsToAssignedAlignment,
              withinSelectedStretch: gpsCheck.withinSelectedStretch,
              verificationResult,
              verificationNote,
              verifiedAt,
              captureSource: 'LIVE_CAMERA',
              isTestingBypass: false,
            },
            evidenceCategory,
            evidenceDescription:
              evidenceCategory === 'Other' ? metadata?.evidenceDescription?.trim() || null : null,
            uploadedById: new mongoose.Types.ObjectId(user.id),
          });
        } else {
          const stored = await storageAdapter.save(
            file.buffer,
            file.originalname,
            normMime,
            subfolder
          );
          writtenLocalKeys.push(stored.storageKey);

          docs.push({
            projectId: entry.projectId,
            workEntryId: entry._id,
            photoType,
            uploadStatus: 'UPLOADED',
            storageProvider: 'LOCAL',
            storageKey: stored.storageKey,
            url: `/api/work-entries/${entry._id.toString()}/photos/file/${encodeURIComponent(stored.storageKey)}`,
            contentSha256: sha256,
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
              distanceFromAlignmentM: gpsCheck.alignmentDistanceM,
              alignmentDistanceM: gpsCheck.alignmentDistanceM,
              detectedChainageM: gpsCheck.detectedChainageM,
              detectedChainageText: gpsCheck.detectedChainageText,
              chainageDifferenceM: gpsCheck.chainageDifferenceM,
              chainageDifferenceDirection: gpsCheck.chainageDifferenceDirection,
              stretchDistanceM: gpsCheck.stretchDistanceM,
              belongsToAssignedAlignment: gpsCheck.belongsToAssignedAlignment,
              withinSelectedStretch: gpsCheck.withinSelectedStretch,
              verificationResult,
              verificationNote,
              verifiedAt,
              captureSource: 'LIVE_CAMERA',
              isTestingBypass: false,
            },
            evidenceCategory,
            evidenceDescription:
              evidenceCategory === 'Other' ? metadata?.evidenceDescription?.trim() || null : null,
            uploadedById: new mongoose.Types.ObjectId(user.id),
          });
        }
      }

      const created = (await WorkPhoto.insertMany(docs)) as unknown as WorkPhotoDocument[];
      const verificationStatus = await this.getVerificationStatus(entry._id);

      return { photos: created, verificationStatus };
    } catch (error) {
      await Promise.all([
        ...writtenLocalKeys.map((k) => storageAdapter.delete(k)),
        ...uploadedCloudinaryAssets.map((a) =>
          cloudinaryStorage.destroyAsset(a.publicId, a.deliveryType)
        ),
      ]);
      throw error;
    }
  }

  public static async submitUnavailableReason(
    _user: AuthUserPayload,
    _workEntryId: string,
    photoType: 'BEFORE' | 'AFTER',
    _reason: string,
    _notes?: string
  ) {
    const label =
      photoType === 'BEFORE' ? 'BEFORE WORK PHOTO REQUIRED' : 'AFTER WORK PHOTO REQUIRED';
    const err = new Error(
      `${label}: Bypassing live camera capture is disabled. Capture a live site photo with verified GPS.`
    );
    (err as any).statusCode = 400;
    (err as any).code = 'CAMERA_BYPASS_NOT_ALLOWED';
    throw err;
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
  ): Promise<
    | { kind: 'LOCAL'; absolutePath: string; mimeType: string }
    | { kind: 'CLOUDINARY'; buffer: Buffer; mimeType: string }
  > {
    const entry = await this.resolveAndAuthorizeEntry(user, workEntryId);
    const photo = await WorkPhoto.findOne({
      workEntryId: entry._id,
      uploadStatus: 'UPLOADED',
      $or: [{ storageKey }, { cloudinaryPublicId: storageKey }],
    }).exec();

    if (!photo || (!photo.storageKey && !photo.cloudinaryPublicId)) {
      const err = new Error('Photo not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    if (photo.storageProvider === 'CLOUDINARY') {
      const publicId = photo.cloudinaryPublicId || photo.storageKey!;
      const { buffer, contentType } = await cloudinaryStorage.fetchAssetBuffer({
        publicId,
        deliveryType: photo.cloudinaryDeliveryType || 'authenticated',
        format: photo.cloudinaryFormat,
        version: photo.cloudinaryVersion,
      });
      return {
        kind: 'CLOUDINARY',
        buffer,
        mimeType: photo.mimeType || contentType || 'image/jpeg',
      };
    }

    const key = photo.storageKey!;
    const absolutePath = storageAdapter.getAbsoluteFilePath(key);
    const exists = await storageAdapter.exists(key);
    if (!exists) {
      const err = new Error('Photo file not found on storage.');
      (err as any).statusCode = 404;
      throw err;
    }

    return { kind: 'LOCAL', absolutePath, mimeType: photo.mimeType || 'image/jpeg' };
  }
}
