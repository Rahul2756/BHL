import { Request, Response } from 'express';
import { AdminDashboardService } from '../services/adminDashboard.service';
import { DailyAnalyticsService } from '../services/dailyAnalytics.service';

export class AdminDashboardController {
  public static async getExecutiveSummary(req: Request, res: Response): Promise<void> {
    try {
      const data = await AdminDashboardService.getExecutiveSummary(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute BFHL executive summary.',
      });
    }
  }

  public static async getDailyAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const data = await DailyAnalyticsService.getDailyAnalytics(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute BFHL daily analytics.',
      });
    }
  }
}
