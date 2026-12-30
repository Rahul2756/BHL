import crypto from 'crypto';
import { Readable } from 'stream';
import mongoose from 'mongoose';
import { ALLOWED_RFI_MIME_TYPES, MAX_RFI_FILE_SIZE_BYTES } from '../models/Rfi';

const RFI_BUCKET_NAME = 'rfi_documents';

export function validateRfiDocumentMagicBytes(buffer: Buffer, rawMime: string): string {
  const normMime =
    (rawMime || '').toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : (rawMime || '').toLowerCase();

  if (!ALLOWED_RFI_MIME_TYPES.includes(normMime as any)) {
    const err = new Error(
      `Unsupported RFI file format (${rawMime || 'unknown'}). Upload a PDF, JPG, JPEG, or PNG file.`
    );
    (err as any).statusCode = 400;
    throw err;
  }

  if (!buffer || buffer.length === 0) {
    const err = new Error('Uploaded RFI document is empty.');
    (err as any).statusCode = 400;
    throw err;
  }

  if (buffer.length > MAX_RFI_FILE_SIZE_BYTES) {
    const err = new Error('Uploaded RFI document exceeds the maximum allowed 50 MB size limit.');
    (err as any).statusCode = 400;
    throw err;
  }

  if (normMime === 'application/pdf') {
    if (buffer.slice(0, 4).toString('ascii') !== '%PDF') {
      const err = new Error('Invalid PDF file signature.');
      (err as any).statusCode = 400;
      throw err;
    }
  } else if (normMime === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      const err = new Error('Invalid JPEG image signature.');
      (err as any).statusCode = 400;
      throw err;
    }
  } else if (normMime === 'image/png') {
    const sig = buffer.slice(0, 8);
    const expected = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (sig.length < 8 || !sig.equals(expected)) {
      const err = new Error('Invalid PNG image signature.');
      (err as any).statusCode = 400;
      throw err;
    }
  }

  return normMime;
}

function getBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not initialized for GridFS RFI storage.');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: RFI_BUCKET_NAME });
}

/**
 * Permanent MongoDB GridFS storage adapter for BFHL RFI originals & Page-1 previews.
 * Survives ephemeral serverless containers without relying on temporary local filesystem state.
 */
export const rfiStorage = {
  async saveBuffer(params: {
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    metadata?: Record<string, any>;
  }): Promise<{
    gridFsFileId: mongoose.Types.ObjectId;
    sha256Hash: string;
    fileSizeBytes: number;
  }> {
    const bucket = getBucket();
    const sha256Hash = crypto.createHash('sha256').update(params.buffer).digest('hex');

    const gridFsFileId = await new Promise<mongoose.Types.ObjectId>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(params.fileName, {
        contentType: params.mimeType,
        metadata: {
          ...(params.metadata || {}),
          mimeType: params.mimeType,
          sha256Hash,
          uploadedAt: new Date(),
        },
      });

      uploadStream.on('error', reject);
      uploadStream.on('finish', () => resolve(uploadStream.id as mongoose.Types.ObjectId));

      Readable.from(params.buffer).pipe(uploadStream);
    });

    return {
      gridFsFileId,
      sha256Hash,
      fileSizeBytes: params.buffer.length,
    };
  },

  openDownloadStream(fileId: mongoose.Types.ObjectId | string) {
    const bucket = getBucket();
    const oid = typeof fileId === 'string' ? new mongoose.Types.ObjectId(fileId) : fileId;
    return bucket.openDownloadStream(oid);
  },

  async exists(fileId: mongoose.Types.ObjectId | string): Promise<boolean> {
    const bucket = getBucket();
    const oid = typeof fileId === 'string' ? new mongoose.Types.ObjectId(fileId) : fileId;
    const files = await bucket.find({ _id: oid }).limit(1).toArray();
    return files.length > 0;
  },

  async deleteFile(fileId: mongoose.Types.ObjectId | string): Promise<void> {
    try {
      const bucket = getBucket();
      const oid = typeof fileId === 'string' ? new mongoose.Types.ObjectId(fileId) : fileId;
      await bucket.delete(oid);
    } catch {
      // Ignore missing cleanup targets
    }
  },
};
