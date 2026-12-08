import { Request, Response, NextFunction } from 'express';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const status = Number(err?.statusCode) || Number(err?.status) || 500;
  const message =
    err instanceof Error ? err.message : 'An unexpected internal server error occurred.';

  if (status >= 500) {
    console.error('[BFHL ErrorHandler]', err);
  }

  res.status(status).json({
    success: false,
    error: message,
    ...(err?.code ? { code: err.code } : {}),
  });
}
