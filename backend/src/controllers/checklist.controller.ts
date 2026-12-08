import { Request, Response } from 'express';
import { ChecklistService } from '../services/checklist.service';
import {
  validateSubmitChecklistInput,
  validateUpdateChecklistInput,
} from '../validators/checklist.validator';

export class ChecklistController {
  public static async getTemplate(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const data = await ChecklistService.getChecklistTemplateForEntry(
        req.user,
        String(req.params.entryId)
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to fetch checklist template.',
      });
    }
  }

  public static async submitChecklist(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const validation = validateSubmitChecklistInput(req.body);
      if (!validation.isValid || !validation.data) {
        res.status(400).json({
          success: false,
          error: validation.error || 'Invalid checklist payload.',
        });
        return;
      }
      const checklist = await ChecklistService.submitChecklist(
        req.user,
        String(req.params.entryId),
        validation.data
      );
      res.status(201).json({
        success: true,
        message: 'Quality inspection checklist submitted successfully.',
        data: checklist,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to submit quality checklist.',
      });
    }
  }

  public static async updateChecklist(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required.' });
        return;
      }
      const validation = validateUpdateChecklistInput(req.body);
      if (!validation.isValid || !validation.data) {
        res.status(400).json({
          success: false,
          error: validation.error || 'Invalid checklist update.',
        });
        return;
      }
      const checklist = await ChecklistService.updateChecklist(
        req.user,
        String(req.params.entryId),
        validation.data,
        req.ip,
        req.headers['user-agent']
      );
      res.status(200).json({
        success: true,
        message: 'Quality inspection checklist updated.',
        data: checklist,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: err.message || 'Failed to update checklist.',
      });
    }
  }
}
