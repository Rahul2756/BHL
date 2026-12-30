import { Request, Response } from 'express';
import { AdminDashboardService } from '../services/adminDashboard.service';
import { DailyAnalyticsService } from '../services/dailyAnalytics.service';
import { SpatialAlignmentService } from '../services/spatialAlignment.service';
import { ChainageDprService } from '../services/chainageDpr.service';
import { FieldSubmissionsService } from '../services/fieldSubmissions.service';
import { ReportsService } from '../services/reports.service';
import { ExcelDprImportService } from '../services/excelDprImport.service';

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

  public static async getWhatsAppSummary(req: Request, res: Response): Promise<void> {
    try {
      const data = await ChainageDprService.getWhatsAppSummary(req.query);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to compute BFHL WhatsApp Daily Summary.',
      });
    }
  }

  public static async previewDprExcel(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file || !req.file.buffer) {
        res.status(400).json({
          success: false,
          error: 'Please upload a valid .xlsx or .xls DPR workbook file.',
        });
        return;
      }

      let activityOverrides: Record<string, string> | undefined;
      if (typeof req.body?.activityOverrides === 'string' && req.body.activityOverrides.trim()) {
        try {
          activityOverrides = JSON.parse(req.body.activityOverrides);
        } catch {
          res.status(400).json({
            success: false,
            error: 'Invalid activityOverrides JSON format.',
          });
          return;
        }
      }

      const data = await ExcelDprImportService.previewWorkbook({
        buffer: req.file.buffer,
        fileName: req.file.originalname || 'dpr-upload.xlsx',
        activityOverrides,
      });

      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to preview DPR Excel workbook.',
      });
    }
  }

  public static async confirmDprExcel(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file || !req.file.buffer) {
        res.status(400).json({
          success: false,
          error: 'Please attach the DPR Excel workbook file to confirm import.',
        });
        return;
      }
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Unauthorized.' });
        return;
      }

      let activityOverrides: Record<string, string> | undefined;
      if (typeof req.body?.activityOverrides === 'string' && req.body.activityOverrides.trim()) {
        activityOverrides = JSON.parse(req.body.activityOverrides);
      }

      let approvedChangedRowNumbers: number[] | undefined;
      if (typeof req.body?.approvedChangedRowNumbers === 'string' && req.body.approvedChangedRowNumbers.trim()) {
        approvedChangedRowNumbers = JSON.parse(req.body.approvedChangedRowNumbers);
      }

      const crossSourceAction =
        req.body?.crossSourceAction === 'IMPORT_AND_FLAG' ? 'IMPORT_AND_FLAG' : 'SKIP';
      const applyScheduleIfDetected = req.body?.applyScheduleIfDetected !== 'false';

      const data = await ExcelDprImportService.confirmImport({
        buffer: req.file.buffer,
        fileName: req.file.originalname || 'dpr-upload.xlsx',
        adminUser: {
          userId: req.user.id,
          fullName: req.user.fullName,
          role: req.user.role,
        },
        activityOverrides,
        approvedChangedRowNumbers,
        crossSourceAction,
        applyScheduleIfDetected,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      });

      res.status(201).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to import DPR Excel workbook.',
      });
    }
  }

  public static async listDprImportHistory(_req: Request, res: Response): Promise<void> {
    try {
      const data = await ExcelDprImportService.listImportHistory();
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load DPR import history.',
      });
    }
  }

  public static async getDprImportBatchDetail(req: Request, res: Response): Promise<void> {
    try {
      const data = await ExcelDprImportService.getImportBatchDetail(String(req.params.id));
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({
        success: false,
        error: err.message || 'Failed to load DPR import batch details.',
      });
    }
  }
}
