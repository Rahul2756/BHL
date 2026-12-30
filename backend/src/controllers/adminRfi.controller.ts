import { Request, Response } from 'express';
import { AdminRfiService } from '../services/adminRfi.service';
import { RfiService } from '../services/rfi.service';

export class AdminRfiController {
  public static async list(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const data = await AdminRfiService.listAdminRfis(req.query);
      res.status(200).json({ success: true, ...data });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load Admin RFI Management register.',
      });
    }
  }

  public static async getDetail(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const data = await AdminRfiService.getAdminRfiDetail(req.user, String(req.params.id || ''));
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 404).json({
        success: false,
        error: err.message || 'Failed to load RFI detail view.',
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
        message: `RFI / WBS Reference ${updated.rfiNumber} updated cleanly with audit record.`,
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
}
