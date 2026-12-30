import cors, { CorsOptions } from 'cors';
import type { NextFunction, Request, Response } from 'express';

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5174',
  'http://localhost:5173',
  'http://localhost:3000',
];

export const ALLOWED_CORS_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
export const ALLOWED_CORS_HEADERS = ['Content-Type', 'Authorization', 'X-Requested-With'];

export function normalizeOrigin(rawOrigin: string): string {
  return rawOrigin
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim()
    .replace(/\/+$/, '');
}

/**
 * Parses comma-separated allowed origins without allowing wildcard "*".
 */
export function parseCorsOrigins(rawEnvOrigins?: string): string[] {
  const source =
    typeof rawEnvOrigins === 'string' && rawEnvOrigins.trim().length > 0
      ? rawEnvOrigins
      : process.env.NODE_ENV === 'production'
        ? ''
        : DEFAULT_DEV_ORIGINS.join(',');

  const parsed = source
    .split(',')
    .map(normalizeOrigin)
    .filter((origin) => Boolean(origin) && origin !== '*');

  return Array.from(new Set(parsed));
}

export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized || normalized === '*') return false;
  return allowedOrigins.includes(normalized);
}

export function createCorsOptions(rawEnvOrigins?: string): CorsOptions {
  return {
    origin: (origin, callback) => {
      const allowedOrigins = parseCorsOrigins(rawEnvOrigins ?? process.env.CORS_ORIGIN);
      if (isOriginAllowed(origin, allowedOrigins)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ALLOWED_CORS_METHODS,
    allowedHeaders: ALLOWED_CORS_HEADERS,
    optionsSuccessStatus: 204,
    maxAge: 86400,
  };
}

export function createCorsMiddleware(rawEnvOrigins?: string) {
  return cors(createCorsOptions(rawEnvOrigins));
}

/**
 * Applies exact-allowlist CORS headers on fallback responses if initialization fails before Express runs.
 */
export function applyCorsHeadersToResponse(
  req: Request,
  res: Response,
  rawEnvOrigins?: string
): boolean {
  const originHeader = typeof req.headers?.origin === 'string' ? req.headers.origin : undefined;
  const allowedOrigins = parseCorsOrigins(rawEnvOrigins ?? process.env.CORS_ORIGIN);
  if (!originHeader || !isOriginAllowed(originHeader, allowedOrigins)) {
    return false;
  }

  const normalizedOrigin = normalizeOrigin(originHeader);
  res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', ALLOWED_CORS_METHODS.join(', '));
  res.setHeader('Access-Control-Allow-Headers', ALLOWED_CORS_HEADERS.join(', '));
  return true;
}

export function runCorsMiddleware(
  req: Request,
  res: Response,
  middleware = createCorsMiddleware()
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (ended: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ended);
      }
    };

    res.once('finish', () => finish(true));

    const next: NextFunction = (err?: unknown) => {
      if (err) {
        if (!settled) {
          settled = true;
          reject(err);
        }
        return;
      }
      finish(res.writableEnded);
    };

    middleware(req, res, next);
  });
}
