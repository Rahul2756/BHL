import { Request, Response } from 'express';
import { WorkEntryService } from '../services/workEntry.service';
import {
  validateCreateWorkEntryInput,
  validateUpdateWorkEntryInput,
} from '../validators/workEntry.validator';

export class WorkEntryController {
  public static async getDashboardSummary(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
      const summary = await WorkEntryService.getDashboardSummary(req.user, dateParam);
      res.status(200).json({ success: true, data: summary });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load dashboard summary.',
      });
    }
  }

  public static async createEntry(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const validation = validateCreateWorkEntryInput(req.body);
      if (!validation.isValid || !validation.data) {
        res.status(400).json({
          success: false,
          error: validation.error || 'Invalid work entry payload.',
        });
        return;
      }
      const result = await WorkEntryService.createWorkEntry(req.user, validation.data);
      res.status(201).json({
        success: true,
        message: 'Work entry submitted successfully.',
        data: result,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to create work entry.',
        ...(err.conflictEntry ? { conflictEntry: err.conflictEntry } : {}),
      });
    }
  }

  public static async listEntries(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const result = await WorkEntryService.listWorkEntries(req.user, req.query);
      res.status(200).json({
        success: true,
        data: result.entries,
        pagination: result.pagination,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load submissions.',
      });
    }
  }

  public static async getEntryById(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const entry = await WorkEntryService.getWorkEntryById(req.user, String(req.params.id));
      res.status(200).json({ success: true, data: entry });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load work entry.',
      });
    }
  }

  public static async updateEntry(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const validation = validateUpdateWorkEntryInput(req.body);
      if (!validation.isValid || !validation.data) {
        res.status(400).json({
          success: false,
          error: validation.error || 'Invalid update payload.',
        });
        return;
      }
      const result = await WorkEntryService.updateWorkEntry(
        req.user,
        String(req.params.id),
        validation.data,
        req.ip,
        req.headers['user-agent']
      );
      res.status(200).json({
        success: true,
        message: 'Work entry updated successfully.',
        data: result,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to update work entry.',
        ...(err.code ? { code: err.code } : {}),
        ...(err.conflictEntry ? { conflictEntry: err.conflictEntry } : {}),
      });
    }
  }

  public static async getAuditLogs(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const logs = await WorkEntryService.getAuditLogs(req.user, String(req.params.id));
      res.status(200).json({ success: true, data: logs });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to fetch audit history.',
      });
    }
  }

  public static async archiveEntry(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const reason = String(req.body?.deletionReason || '');
      const result = await WorkEntryService.softDeleteWorkEntry(
        req.user,
        String(req.params.id),
        reason,
        req.ip,
        req.headers['user-agent']
      );
      res.status(200).json({
        success: true,
        message: 'Work entry archived (soft deleted) with audit trail.',
        data: result,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to archive work entry.',
      });
    }
  }
}
