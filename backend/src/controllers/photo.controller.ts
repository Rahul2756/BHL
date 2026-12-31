import { Request, Response } from 'express';
import { PhotoService } from '../services/photo.service';

export class PhotoController {
  public static async uploadPhotos(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const entryId = String(req.params.entryId);
      const photoType = String(req.body?.photoType || '').toUpperCase() as 'BEFORE' | 'AFTER';
      const files = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];

      const lat = req.body?.latitude !== undefined ? Number(req.body.latitude) : undefined;
      const lon = req.body?.longitude !== undefined ? Number(req.body.longitude) : undefined;
      const acc = req.body?.accuracyM !== undefined ? Number(req.body.accuracyM) : undefined;
      const fromChainageM =
        req.body?.fromChainageM !== undefined && req.body?.fromChainageM !== ''
          ? Number(req.body.fromChainageM)
          : undefined;
      const toChainageM =
        req.body?.toChainageM !== undefined && req.body?.toChainageM !== ''
          ? Number(req.body.toChainageM)
          : undefined;
      const capturedAt = req.body?.capturedAt ? new Date(req.body.capturedAt) : undefined;

      const result = await PhotoService.uploadPhotos(req.user, entryId, photoType, files, {
        capturedAt: capturedAt && !isNaN(capturedAt.getTime()) ? capturedAt : undefined,
        latitude: lat,
        longitude: lon,
        accuracyM: acc,
        fromChainageM: Number.isFinite(fromChainageM) ? fromChainageM : undefined,
        toChainageM: Number.isFinite(toChainageM) ? toChainageM : undefined,
        evidenceCategory: req.body?.evidenceCategory,
        evidenceDescription: req.body?.evidenceDescription,
        captureSource: req.body?.captureSource,
      });

      res.status(201).json({
        success: true,
        message: `${result.photos.length} ${photoType} photo(s) uploaded.`,
        data: result,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to upload photos.',
        ...(err.code ? { code: err.code } : {}),
        ...(err.verification ? { verification: err.verification } : {}),
      });
    }
  }

  public static async submitUnavailableReason(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const entryId = String(req.params.entryId);
      const photoType = String(req.body?.photoType || '').toUpperCase() as 'BEFORE' | 'AFTER';
      const result = await PhotoService.submitUnavailableReason(
        req.user,
        entryId,
        photoType,
        req.body?.reason,
        req.body?.notes
      );

      res.status(200).json({
        success: true,
        message: 'Photo unavailable reason saved.',
        data: result,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to save unavailable reason.',
        ...(err.code ? { code: err.code } : {}),
      });
    }
  }

  public static async listPhotos(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const data = await PhotoService.listPhotos(req.user, String(req.params.entryId));
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to fetch photos.',
      });
    }
  }

  public static async getPhotoFile(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const entryId = String(req.params.entryId);
      const rawKey = String((req.params as any)[0] || '');
      const storageKey = decodeURIComponent(rawKey);
      const fileResult = await PhotoService.getPhotoFile(
        req.user,
        entryId,
        storageKey
      );
      res.setHeader('Content-Type', fileResult.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      if (fileResult.kind === 'CLOUDINARY') {
        res.send(fileResult.buffer);
        return;
      }
      res.sendFile(fileResult.absolutePath);
    } catch (err: any) {
      res.status(err.statusCode || 404).json({
        success: false,
        error: err.message || 'Photo file not found.',
        ...(err.code ? { code: err.code } : {}),
      });
    }
  }
}
