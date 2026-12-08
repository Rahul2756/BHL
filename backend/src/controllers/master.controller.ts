import { Request, Response } from 'express';
import { Activity } from '../models';
import { WorkEntryService, getIndiaBusinessDateStr } from '../services/workEntry.service';
import { getDatabaseStatus } from '../config/db';
import { BFHL_PENDING_CONFIRMATIONS } from '../data/bfhlPendingConfirmations';
import { ensureBfhlMasterData } from '../utils/seedBfhlMaster';

export class MasterController {
  public static async health(_req: Request, res: Response): Promise<void> {
    const db = getDatabaseStatus();
    res.status(200).json({
      success: true,
      service: 'bfhl-team-lead-portal-api',
      businessDate: getIndiaBusinessDateStr(),
      database: db,
    });
  }

  public static async getProject(req: Request, res: Response): Promise<void> {
    try {
      const project = await WorkEntryService.resolveProject();
      res.status(200).json({
        success: true,
        data: project,
        businessDate: getIndiaBusinessDateStr(),
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        error: err.message || 'Failed to load BFHL project configuration.',
      });
    }
  }

  public static async listActivities(req: Request, res: Response): Promise<void> {
    try {
      let activities = await Activity.find({ isActive: true })
        .sort({ displayOrder: 1 })
        .lean();

      if (activities.length === 0) {
        await ensureBfhlMasterData();
        activities = await Activity.find({ isActive: true })
          .sort({ displayOrder: 1 })
          .lean();
      }

      if (
        typeof req.query.activityType === 'string' &&
        ['Main', 'Miscellaneous'].includes(req.query.activityType)
      ) {
        activities = activities.filter((a) => a.activityType === req.query.activityType);
      }

      res.status(200).json({
        success: true,
        data: activities,
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        error: err.message || 'Failed to load BFHL activities.',
      });
    }
  }

  public static async getPendingConfirmations(_req: Request, res: Response): Promise<void> {
    res.status(200).json({
      success: true,
      data: BFHL_PENDING_CONFIRMATIONS,
    });
  }
}
