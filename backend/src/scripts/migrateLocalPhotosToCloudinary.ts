import crypto from 'crypto';
import fs from 'fs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { DailyWorkEntry, WorkPhoto } from '../models';
import { storageAdapter } from '../storage/localStorage';
import { cloudinaryStorage } from '../storage/cloudinaryStorage';

/**
 * Non-destructive migration utility for moving historical LOCAL WorkPhoto files to Cloudinary.
 *
 * Usage:
 *   DRY RUN (default):  npx tsx src/scripts/migrateLocalPhotosToCloudinary.ts
 *   APPLY MIGRATION:    npx tsx src/scripts/migrateLocalPhotosToCloudinary.ts --apply
 *
 * Safety guarantees:
 * - Preserves existing WorkPhoto _id, workEntryId, GPS, checklist, and audit references.
 * - Never deletes local files from disk.
 * - Uses deterministic public_id (`migrated_<photoId>`) to prevent duplicate uploads.
 * - Verifies uploaded Cloudinary asset exists before updating MongoDB record.
 * - Records `migratedFromLocalKey` and `migratedAt` so rollback is trivial if ever needed.
 */
async function main() {
  const applyChanges = process.argv.includes('--apply');

  if (!cloudinaryStorage.isConfigured()) {
    throw new Error(
      'Cloudinary environment variables (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) must be configured first.'
    );
  }

  const connected = await connectDatabase();
  if (!connected) {
    throw new Error('Could not connect to BFHL MongoDB.');
  }

  try {
    const localPhotos = await WorkPhoto.find({
      uploadStatus: 'UPLOADED',
      storageProvider: 'LOCAL',
    })
      .sort({ createdAt: 1 })
      .exec();

    console.log(
      `[BFHL Cloudinary Migration] Mode=${applyChanges ? 'APPLY' : 'DRY_RUN'} | Found ${localPhotos.length} LOCAL photo record(s).`
    );

    let migratedCount = 0;
    let skippedMissingFile = 0;
    let failedCount = 0;

    for (const photo of localPhotos) {
      if (!photo.storageKey) {
        skippedMissingFile += 1;
        continue;
      }

      if (photo.cloudinaryPublicId) {
        // Already linked to a Cloudinary asset
        continue;
      }

      const existsOnDisk = await storageAdapter.exists(photo.storageKey);
      if (!existsOnDisk) {
        skippedMissingFile += 1;
        console.warn(
          `[SKIP - MISSING FILE] photoId=${photo._id.toString()} key=${photo.storageKey}`
        );
        continue;
      }

      const entry = await DailyWorkEntry.findById(photo.workEntryId).select('projectId').lean();
      if (!entry) {
        failedCount += 1;
        console.warn(
          `[SKIP - ORPHAN ENTRY] photoId=${photo._id.toString()} workEntryId=${photo.workEntryId.toString()}`
        );
        continue;
      }

      if (!applyChanges) {
        const targetFolder = cloudinaryStorage.buildWorkPhotoFolder(
          entry.projectId.toString(),
          photo.workEntryId.toString(),
          photo.photoType
        );
        console.log(
          `[DRY RUN] Would migrate photoId=${photo._id.toString()} -> ${targetFolder}/migrated_${photo._id.toString()}`
        );
        migratedCount += 1;
        continue;
      }

      try {
        const absPath = storageAdapter.getAbsoluteFilePath(photo.storageKey);
        const fileBuffer = await fs.promises.readFile(absPath);
        const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

        const uploaded = await cloudinaryStorage.uploadWorkPhoto({
          buffer: fileBuffer,
          originalFileName: photo.originalFileName || `migrated_${photo._id.toString()}.jpg`,
          mimeType: photo.mimeType || 'image/jpeg',
          projectId: entry.projectId.toString(),
          workEntryId: photo.workEntryId.toString(),
          photoType: photo.photoType,
          deterministicPublicId: `migrated_${photo._id.toString()}`,
        });

        const verifiedInCloud = await cloudinaryStorage.assetExists(
          uploaded.publicId,
          uploaded.deliveryType
        );
        if (!verifiedInCloud) {
          throw new Error(`Uploaded Cloudinary asset ${uploaded.publicId} could not be verified.`);
        }

        const oldLocalKey = photo.storageKey;
        photo.projectId = entry.projectId;
        photo.migratedFromLocalKey = oldLocalKey;
        photo.migratedAt = new Date();
        photo.storageProvider = 'CLOUDINARY';
        photo.storageKey = uploaded.publicId;
        photo.url = `/api/work-entries/${photo.workEntryId.toString()}/photos/file/${encodeURIComponent(uploaded.publicId)}`;
        photo.cloudinaryPublicId = uploaded.publicId;
        photo.cloudinarySecureUrl = uploaded.secureUrl;
        photo.cloudinaryFormat = uploaded.format;
        photo.cloudinaryAssetId = uploaded.assetId;
        photo.cloudinaryResourceType = uploaded.resourceType;
        photo.cloudinaryDeliveryType = uploaded.deliveryType;
        photo.cloudinaryVersion = uploaded.version;
        photo.cloudinaryFolder = uploaded.folder;
        photo.contentSha256 = sha256;

        await photo.save();
        migratedCount += 1;
        console.log(`[MIGRATED] photoId=${photo._id.toString()} -> ${uploaded.publicId}`);
      } catch (err: any) {
        failedCount += 1;
        console.error(
          `[ERROR] photoId=${photo._id.toString()}: ${err?.message || 'Migration failed'}`
        );
      }
    }

    console.log(
      `[BFHL Cloudinary Migration Summary] mode=${applyChanges ? 'APPLY' : 'DRY_RUN'} eligible=${migratedCount} skippedMissingFile=${skippedMissingFile} failed=${failedCount}`
    );
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  console.error('[BFHL Cloudinary Migration Fatal]', err?.message || err);
  process.exit(1);
});
