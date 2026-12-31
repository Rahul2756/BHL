import dotenv from 'dotenv';
import path from 'path';
import { parseCorsOrigins } from './cors';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const EXPECTED_CLOUDINARY_CLOUD_NAME = 'kvfztk3d';

/**
 * Safely trims whitespace and strips accidental wrapping single/double quotes from env vars.
 */
export function sanitizeEnvValue(raw?: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  mongoUri: string;
  corsOrigins: string[];
  jwtSecret: string;
  jwtExpiresIn: string;
  photoStorageDir: string;
  ieDocumentsDir: string;
  bfhlAlignmentFilePath: string;
  gpsMaxDistanceM: number;
  gpsMaxAccuracyM: number;
  gpsTestingModeEnabled: boolean;
  cloudinaryCloudName: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
  cloudinaryDeliveryType: 'authenticated' | 'upload' | 'private';
  cloudinaryFolderPrefix: string;
}

const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGIN);

const KNOWN_PLACEHOLDERS = [
  'replace_with_a_high_entropy',
  'your_jwt_secret_key',
  'dev_secret_key',
  'change_me',
  'changeme',
  'placeholder',
];

export function validateJwtSecret(rawSecret: string | undefined, nodeEnv: string): string {
  const isProduction = nodeEnv === 'production';

  if (isProduction) {
    if (!rawSecret || rawSecret.trim().length === 0) {
      throw new Error(
        'FATAL: JWT_SECRET environment variable is mandatory in production mode (minimum 32 characters).'
      );
    }
    const trimmed = rawSecret.trim();
    if (trimmed.length < 32) {
      throw new Error(
        `FATAL: JWT_SECRET is too short for production (${trimmed.length} chars; min 32 required).`
      );
    }
    const lower = trimmed.toLowerCase();
    if (KNOWN_PLACEHOLDERS.some((p) => lower.includes(p))) {
      throw new Error('FATAL: JWT_SECRET contains a placeholder value in production.');
    }
    return trimmed;
  }

  if (rawSecret && rawSecret.trim().length > 0) {
    return rawSecret.trim();
  }

  // Non-production ephemeral dev fallback (unique per process if unset, or deterministic for test env)
  if (nodeEnv === 'test') {
    return 'bfhl_test_ephemeral_jwt_secret_32_characters_minimum_key';
  }
  return 'bfhl_local_dev_only_jwt_secret_configure_env_before_prod';
}

/**
 * Trims and validates MONGODB_URI scheme without exposing credentials in errors or logs.
 */
export function validateMongoUri(
  rawUri: string | undefined,
  currentNodeEnv: string = process.env.NODE_ENV || 'development'
): string {
  const trimmed = typeof rawUri === 'string' ? rawUri.trim() : '';

  if (!trimmed) {
    if (currentNodeEnv === 'production') {
      throw new Error(
        'FATAL: MONGODB_URI environment variable is mandatory in production mode and must start with "mongodb://" or "mongodb+srv://".'
      );
    }
    return 'mongodb://localhost:27017/bfhl_field_portal';
  }

  if (!/^mongodb(\+srv)?:\/\//.test(trimmed)) {
    throw new Error(
      'FATAL: Invalid MONGODB_URI scheme. Expected connection string to start with "mongodb://" or "mongodb+srv://".'
    );
  }

  // Guardrail: prevent accidental connection to the NH-334 reference database
  if (trimmed.toLowerCase().includes('nh334')) {
    throw new Error(
      'FATAL: MONGODB_URI must not point to an NH-334 database. BFHL requires an independent MongoDB database.'
    );
  }

  return trimmed;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const mongoUri = validateMongoUri(process.env.MONGODB_URI, nodeEnv);

/**
 * Strict 100 m GPS verification is mandatory across all environments (dev/test/production).
 * Temporary development testing-mode bypass is permanently disabled.
 */
export function resolveGpsTestingModeEnabled(
  _currentNodeEnv: string = process.env.NODE_ENV || nodeEnv,
  _rawFlag: string | undefined = process.env.GPS_TESTING_MODE
): boolean {
  return false;
}

  const sanitizedCloudinaryDelivery = sanitizeEnvValue(process.env.CLOUDINARY_DELIVERY_TYPE);

  export const config: AppConfig = {
  port: Number(process.env.PORT) || 5050,
  nodeEnv,
  mongoUri,
  corsOrigins,
  jwtSecret: validateJwtSecret(process.env.JWT_SECRET, nodeEnv),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  photoStorageDir: path.resolve(
    process.cwd(),
    process.env.PHOTO_STORAGE_DIR || 'uploads/work-photos'
  ),
  ieDocumentsDir: path.resolve(
    process.cwd(),
    process.env.IE_DOCUMENTS_DIR || 'uploads/ie-documents'
  ),
  bfhlAlignmentFilePath: (process.env.BFHL_ALIGNMENT_FILE_PATH || '').trim(),
  gpsMaxDistanceM: Number(process.env.GPS_MAX_DISTANCE_M) > 0 ? Number(process.env.GPS_MAX_DISTANCE_M) : 100,
  gpsMaxAccuracyM: Number(process.env.GPS_MAX_ACCURACY_M) > 0 ? Number(process.env.GPS_MAX_ACCURACY_M) : 150,
  gpsTestingModeEnabled: resolveGpsTestingModeEnabled(nodeEnv),
  cloudinaryCloudName: sanitizeEnvValue(process.env.CLOUDINARY_CLOUD_NAME),
  cloudinaryApiKey: sanitizeEnvValue(process.env.CLOUDINARY_API_KEY),
  cloudinaryApiSecret: sanitizeEnvValue(process.env.CLOUDINARY_API_SECRET),
  cloudinaryDeliveryType:
    sanitizedCloudinaryDelivery === 'upload' ||
    sanitizedCloudinaryDelivery === 'private'
      ? sanitizedCloudinaryDelivery
      : 'authenticated',
  cloudinaryFolderPrefix: (
    sanitizeEnvValue(process.env.CLOUDINARY_FOLDER_PREFIX) || 'bfhl/work-photos'
  ).replace(/^\/+|\/+$/g, ''),
};
