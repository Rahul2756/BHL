import { Request, Response } from 'express';
import { AdminDashboardService } from '../services/adminDashboard.service';
import { DailyAnalyticsService } from '../services/dailyAnalytics.service';
import { SpatialAlignmentService } from '../services/spatialAlignment.service';
import { ChainageDprService } from '../services/chainageDpr.service';
import { FieldSubmissionsService } from '../services/fieldSubmissions.service';
import { ReportsService } from '../services/reports.service';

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

  public static async getSpatialAlignment(req: Request, res: Response): Promise<void> {
    try {
      const data = await SpatialAlignmentService.getSpatialAlignment(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute BFHL spatial alignment.',
      });
    }
  }

  public static async getChainageLogs(req: Request, res: Response): Promise<void> {
    try {
      const data = await ChainageDprService.listChainageLogs(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load BFHL chainage logs register.',
      });
    }
  }

  public static async getChainageLogDetail(req: Request, res: Response): Promise<void> {
    try {
      const data = await ChainageDprService.getChainageLogDetail(String(req.params.id));
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load work entry detail.',
      });
    }
  }

  public static async getDprReport(req: Request, res: Response): Promise<void> {
    try {
      const data = await ChainageDprService.getDprReport(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute BFHL Daily Progress Report.',
      });
    }
  }

  public static async getFieldSubmissions(req: Request, res: Response): Promise<void> {
    try {
      const data = await FieldSubmissionsService.listFieldSubmissions(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load BFHL Field Submissions & Photo Quality.',
      });
    }
  }

  public static async getSingleDayReport(req: Request, res: Response): Promise<void> {
    try {
      const data = await ReportsService.getSingleDayReport(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute BFHL Single Day Report.',
      });
    }
  }

  public static async getOverallReport(req: Request, res: Response): Promise<void> {
    try {
      const data = await ReportsService.getOverallReport(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute BFHL Overall Project Report.',
      });
    }
  }
}
