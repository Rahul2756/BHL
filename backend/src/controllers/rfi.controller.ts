import { Request, Response } from 'express';
import { RfiService } from '../services/rfi.service';

export class RfiController {
  public static async extractPage1(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ success: false, error: 'Select a PDF or image file to extract.' });
        return;
      }

      const data = await RfiService.extractDocument({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        fileName: req.file.originalname,
      });

      res.status(200).json({
        success: true,
        message: 'Page 1 extracted cleanly. Review and confirm all fields before submitting.',
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to extract Page 1 from uploaded RFI document.',
      });
    }
  }

  public static async checkDuplicate(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const rfiNumber = String(req.query.rfiNumber || '').trim();
      const excludeRfiId =
        typeof req.query.excludeRfiId === 'string' ? req.query.excludeRfiId : undefined;

      const result = await RfiService.checkDuplicateRfiNumber({
        rfiNumber,
        excludeRfiId,
      });

      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to check duplicate RFI number.',
      });
    }
  }

  public static async create(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ success: false, error: 'Original RFI PDF or image file is required.' });
        return;
      }

      const rfi = await RfiService.createRfi({
        user: req.user,
        fileBuffer: req.file.buffer,
        originalFileName: req.file.originalname,
        mimeType: req.file.mimetype,
        body: req.body || {},
      });

      res.status(201).json({
        success: true,
        message: `RFI ${rfi.rfiNumber} submitted successfully.`,
        data: rfi,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to save RFI.',
        ...(err.code ? { code: err.code } : {}),
        ...(err.existingRfi ? { existingRfi: err.existingRfi } : {}),
        ...(err.comparisonSummary ? { comparisonSummary: err.comparisonSummary } : {}),
      });
    }
  }

  public static async list(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const data = await RfiService.listRfis(req.user, req.query);
      res.status(200).json({ success: true, ...data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to fetch RFI records.',
      });
    }
  }

  public static async getById(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const rfi = await RfiService.getRfiById(req.user, String(req.params.id || ''));
      res.status(200).json({ success: true, data: rfi });
    } catch (err: any) {
      res.status(err.statusCode || 404).json({
        success: false,
        error: err.message || 'RFI not found.',
      });
    }
  }

  public static async update(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const updated = await RfiService.updateRfi(req.user, String(req.params.id || ''), req.body || {});
      res.status(200).json({
        success: true,
        message: 'RFI details updated cleanly with audit record.',
        data: updated,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to update RFI details.',
        ...(err.code ? { code: err.code } : {}),
        ...(err.existingRfi ? { existingRfi: err.existingRfi } : {}),
        ...(err.comparisonSummary ? { comparisonSummary: err.comparisonSummary } : {}),
      });
    }
  }

  public static async linkWorkEntry(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const rfi = await RfiService.linkExistingEntryFromPortal({
        user: req.user,
        rfiId: String(req.params.id || ''),
        workEntryId: String(req.body?.workEntryId || ''),
        confirmMismatch:
          req.body?.confirmMismatch === true ||
          String(req.body?.confirmMismatch || '').toLowerCase() === 'true',
        mismatchConfirmationNote: req.body?.mismatchConfirmationNote,
      });
      res.status(200).json({
        success: true,
        message: `Submission linked cleanly to RFI / WBS Reference ${rfi.rfiNumber}.`,
        data: rfi,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to link Daily Progress Submission to RFI.',
        ...(err.code ? { code: err.code } : {}),
        ...(err.existingRfi ? { existingRfi: err.existingRfi } : {}),
        ...(err.comparisonSummary ? { comparisonSummary: err.comparisonSummary } : {}),
      });
    }
  }

  public static async streamDocument(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const { stream, mimeType, fileName } = await RfiService.getFileStreamInfo(
        req.user,
        String(req.params.id || ''),
        'document'
      );
      const safeName = fileName.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
      stream.pipe(res);
    } catch (err: any) {
      res.status(err.statusCode || 404).json({
        success: false,
        error: err.message || 'RFI document not found.',
      });
    }
  }

  public static async streamPreview(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const { stream, mimeType, fileName } = await RfiService.getFileStreamInfo(
        req.user,
        String(req.params.id || ''),
        'preview'
      );
      const safeName = fileName.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
      stream.pipe(res);
    } catch (err: any) {
      res.status(err.statusCode || 404).json({
        success: false,
        error: err.message || 'RFI Page-1 preview not found.',
      });
    }
  }
}
