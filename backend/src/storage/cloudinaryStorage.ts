import crypto from 'crypto';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { config } from '../config/env';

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
    const cloudName = (process.env.CLOUDINARY_CLOUD_NAME ?? config.cloudinaryCloudName ?? '').trim();
    const apiKey = (process.env.CLOUDINARY_API_KEY ?? config.cloudinaryApiKey ?? '').trim();
    const apiSecret = (process.env.CLOUDINARY_API_SECRET ?? config.cloudinaryApiSecret ?? '').trim();
    const rawDelivery = (
      process.env.CLOUDINARY_DELIVERY_TYPE ??
      config.cloudinaryDeliveryType ??
      'authenticated'
    ).trim();
    const deliveryType: 'authenticated' | 'upload' | 'private' =
      rawDelivery === 'upload' || rawDelivery === 'private' ? rawDelivery : 'authenticated';
    const folderPrefix = (
      process.env.CLOUDINARY_FOLDER_PREFIX ??
      config.cloudinaryFolderPrefix ??
      'bfhl/work-photos'
    )
      .trim()
      .replace(/^\/+|\/+$/g, '');

    return { cloudName, apiKey, apiSecret, deliveryType, folderPrefix };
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
      throw new Error(
        'Cloudinary storage is not configured on the server. Contact your administrator.'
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
    const response = await fetch(signedUrl);
    if (!response.ok) {
      throw new Error(`Cloudinary asset retrieval failed (HTTP ${response.status}).`);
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
