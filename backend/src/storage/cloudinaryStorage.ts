import crypto from 'crypto';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { config, EXPECTED_CLOUDINARY_CLOUD_NAME, sanitizeEnvValue } from '../config/env';

export class CloudinaryStorageError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly upstreamStatus?: number;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    upstreamStatus?: number
  ) {
    super(message);
    this.name = 'CloudinaryStorageError';
    this.statusCode = statusCode;
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

export interface CloudinaryUploadResult {
  storageProvider: 'CLOUDINARY';
  storageKey: string;
  publicId: string;
  secureUrl: string;
  format: string;
  assetId: string;
  resourceType: string;
  deliveryType: 'authenticated' | 'upload' | 'private';
  version: number;
  folder: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

class CloudinaryStorageAdapter {
  private lastConfiguredSignature = '';

  private readCredentials() {
    const cloudName = sanitizeEnvValue(
      process.env.CLOUDINARY_CLOUD_NAME ?? config.cloudinaryCloudName
    );
    const apiKey = sanitizeEnvValue(process.env.CLOUDINARY_API_KEY ?? config.cloudinaryApiKey);
    const apiSecret = sanitizeEnvValue(
      process.env.CLOUDINARY_API_SECRET ?? config.cloudinaryApiSecret
    );
    const rawDelivery = sanitizeEnvValue(
      process.env.CLOUDINARY_DELIVERY_TYPE ?? config.cloudinaryDeliveryType ?? 'authenticated'
    );
    const deliveryType: 'authenticated' | 'upload' | 'private' =
      rawDelivery === 'upload' || rawDelivery === 'private' ? rawDelivery : 'authenticated';
    const folderPrefix = (
      sanitizeEnvValue(
        process.env.CLOUDINARY_FOLDER_PREFIX ?? config.cloudinaryFolderPrefix ?? 'bfhl/work-photos'
      ) || 'bfhl/work-photos'
    ).replace(/^\/+|\/+$/g, '');

    return { cloudName, apiKey, apiSecret, deliveryType, folderPrefix };
  }

  public getHealthStatus(): {
    cloudinaryConfigured: boolean;
    cloudNameMatchesExpected: boolean;
    deliveryType: 'authenticated' | 'upload' | 'private';
    deliveryStatus: string;
  } {
    const { cloudName, deliveryType } = this.readCredentials();
    const cloudinaryConfigured = this.isConfigured();
    return {
      cloudinaryConfigured,
      cloudNameMatchesExpected: cloudName === EXPECTED_CLOUDINARY_CLOUD_NAME,
      deliveryType,
      deliveryStatus: cloudinaryConfigured
        ? deliveryType === 'authenticated'
          ? 'AUTHENTICATED_SIGNED_DELIVERY'
          : `PUBLIC_${deliveryType.toUpperCase()}_DELIVERY`
        : 'NOT_CONFIGURED',
    };
  }

  public isConfigured(): boolean {
    const isTestEnv = (process.env.NODE_ENV || config.nodeEnv) === 'test';
    if (isTestEnv && process.env.BFHL_ENABLE_CLOUDINARY_IN_TEST !== 'true') {
      return false;
    }
    const { cloudName, apiKey, apiSecret } = this.readCredentials();
    return Boolean(cloudName && apiKey && apiSecret);
  }

  private ensureConfigured() {
    const { cloudName, apiKey, apiSecret, deliveryType, folderPrefix } = this.readCredentials();
    if (!cloudName || !apiKey || !apiSecret) {
      throw new CloudinaryStorageError(
        'Cloudinary storage is not configured on the server. Contact your administrator.',
        503,
        'CLOUDINARY_NOT_CONFIGURED'
      );
    }
    const sig = `${cloudName}:${apiKey}:${apiSecret.length}`;
    if (this.lastConfiguredSignature !== sig) {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      });
      this.lastConfiguredSignature = sig;
    }
    return { cloudName, deliveryType, folderPrefix };
  }

  public buildWorkPhotoFolder(
    projectId: string,
    workEntryId: string,
    photoType: 'BEFORE' | 'AFTER'
  ): string {
    const { folderPrefix } = this.readCredentials();
    const stage = photoType.toLowerCase();
    return `${folderPrefix}/${projectId}/${workEntryId}/${stage}`;
  }

  public async uploadWorkPhoto(params: {
    buffer: Buffer;
    originalFileName: string;
    mimeType: string;
    projectId: string;
    workEntryId: string;
    photoType: 'BEFORE' | 'AFTER';
    deterministicPublicId?: string;
    overrideDeliveryType?: 'authenticated' | 'upload' | 'private';
  }): Promise<CloudinaryUploadResult> {
    const { deliveryType: defaultDelivery } = this.ensureConfigured();
    const deliveryType = params.overrideDeliveryType ?? defaultDelivery;
    const folder = this.buildWorkPhotoFolder(
      params.projectId,
      params.workEntryId,
      params.photoType
    );
    const leafId = params.deterministicPublicId || `${crypto.randomUUID()}_${Date.now()}`;

    const uploaded = await new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          public_id: leafId,
          resource_type: 'image',
          type: deliveryType,
          overwrite: Boolean(params.deterministicPublicId),
          use_filename: false,
          unique_filename: false,
          tags: [
            'bfhl',
            'work-photo',
            params.photoType.toLowerCase(),
            `project_${params.projectId}`,
            `entry_${params.workEntryId}`,
          ],
        },
        (err, result) => {
          if (err || !result) {
            return reject(
              new Error(err?.message || 'Cloudinary upload returned an empty response.')
            );
          }
          resolve(result);
        }
      );
      stream.end(params.buffer);
    });

    return {
      storageProvider: 'CLOUDINARY',
      storageKey: uploaded.public_id,
      publicId: uploaded.public_id,
      secureUrl: uploaded.secure_url,
      format: uploaded.format || 'jpg',
      assetId: uploaded.asset_id || '',
      resourceType: uploaded.resource_type || 'image',
      deliveryType,
      version: Number(uploaded.version) || 1,
      folder,
      originalFileName: params.originalFileName,
      mimeType: params.mimeType,
      fileSizeBytes: Number(uploaded.bytes) || params.buffer.length,
    };
  }

  public getSignedDeliveryUrl(params: {
    publicId: string;
    deliveryType?: 'authenticated' | 'upload' | 'private';
    format?: string | null;
    version?: number | null;
  }): string {
    this.ensureConfigured();
    const deliveryType = params.deliveryType || 'authenticated';

    return cloudinary.url(params.publicId, {
      resource_type: 'image',
      type: deliveryType,
      sign_url: true,
      secure: true,
      ...(params.format ? { format: params.format } : {}),
      ...(params.version ? { version: params.version } : {}),
    });
  }

  public async fetchAssetBuffer(params: {
    publicId: string;
    deliveryType?: 'authenticated' | 'upload' | 'private';
    format?: string | null;
    version?: number | null;
  }): Promise<{ buffer: Buffer; contentType: string }> {
    const signedUrl = this.getSignedDeliveryUrl(params);
    let response: globalThis.Response;
    try {
      response = await fetch(signedUrl);
    } catch {
      throw new CloudinaryStorageError(
        'Cloudinary upstream network failure while retrieving photo asset.',
        502,
        'CLOUDINARY_NETWORK_ERROR'
      );
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new CloudinaryStorageError(
          `Cloudinary authentication failed (upstream HTTP ${response.status}).`,
          502,
          'CLOUDINARY_UPSTREAM_AUTH_ERROR',
          response.status
        );
      }
      if (response.status === 404) {
        throw new CloudinaryStorageError(
          'Cloudinary asset retrieval failed (HTTP 404). Verify asset existence and cloud name configuration.',
          404,
          'CLOUDINARY_ASSET_NOT_FOUND',
          404
        );
      }
      throw new CloudinaryStorageError(
        `Cloudinary asset retrieval failed (upstream HTTP ${response.status}).`,
        502,
        'CLOUDINARY_UPSTREAM_ERROR',
        response.status
      );
    }
    const arrayBuf = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    return {
      buffer: Buffer.from(arrayBuf),
      contentType,
    };
  }

  public async assetExists(
    publicId: string,
    deliveryType: 'authenticated' | 'upload' | 'private' = 'authenticated'
  ): Promise<boolean> {
    try {
      this.ensureConfigured();
      await cloudinary.api.resource(publicId, {
        resource_type: 'image',
        type: deliveryType,
      });
      return true;
    } catch {
      return false;
    }
  }

  public async destroyAsset(
    publicId: string,
    deliveryType: 'authenticated' | 'upload' | 'private' = 'authenticated'
  ): Promise<void> {
    try {
      this.ensureConfigured();
      await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
        type: deliveryType,
        invalidate: true,
      });
    } catch {
      // Safe no-op during rollback cleanup
    }
  }
}

export const cloudinaryStorage = new CloudinaryStorageAdapter();
