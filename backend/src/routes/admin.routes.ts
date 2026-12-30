import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { AdminDashboardController } from '../controllers/adminDashboard.controller';
import { AdminRfiController } from '../controllers/adminRfi.controller';
import { BillingController } from '../controllers/billing.controller';
import { authenticateJwt, requireAdmin } from '../middleware/auth.middleware';

export const adminRouter = Router();

const ieUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 1,
  },
});

const handleIeDocUpload = (req: Request, res: Response, next: NextFunction): void => {
  ieUpload.single('document')(req, res, (err: any) => {
    if (err) {
      res.status(400).json({
        success: false,
        error: err.message || 'IE document upload failed.',
      });
      return;
    }
    next();
  });
};

const dprExcelUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const name = (file.originalname || '').toLowerCase();
    if (
      name.endsWith('.xlsx') ||
      name.endsWith('.xls') ||
      file.mimetype.includes('spreadsheet') ||
      file.mimetype.includes('excel')
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only .xlsx or .xls Excel workbooks are allowed for DPR import.'));
    }
  },
});

const handleDprExcelUpload = (req: Request, res: Response, next: NextFunction): void => {
  dprExcelUpload.single('file')(req, res, (err: any) => {
    if (err) {
      res.status(400).json({
        success: false,
        error: err.message || 'Excel file upload failed.',
      });
      return;
    }
    next();
  });
};

// Strictly restricted to authenticated Admin users
adminRouter.use(authenticateJwt, requireAdmin);

adminRouter.get('/executive-summary', AdminDashboardController.getExecutiveSummary);
adminRouter.get('/daily-analytics', AdminDashboardController.getDailyAnalytics);
adminRouter.get('/spatial-alignment', AdminDashboardController.getSpatialAlignment);
adminRouter.get('/chainage-logs', AdminDashboardController.getChainageLogs);
adminRouter.get('/chainage-logs/:id/detail', AdminDashboardController.getChainageLogDetail);
adminRouter.get('/dpr', AdminDashboardController.getDprReport);
adminRouter.get('/whatsapp-summary', AdminDashboardController.getWhatsAppSummary);
adminRouter.post('/dpr-import/preview', handleDprExcelUpload, AdminDashboardController.previewDprExcel);
adminRouter.post('/dpr-import/confirm', handleDprExcelUpload, AdminDashboardController.confirmDprExcel);
adminRouter.get('/dpr-import/history', AdminDashboardController.listDprImportHistory);
adminRouter.get('/dpr-import/history/:id', AdminDashboardController.getDprImportBatchDetail);
adminRouter.get('/field-submissions', AdminDashboardController.getFieldSubmissions);
adminRouter.get('/reports/single-day', AdminDashboardController.getSingleDayReport);
adminRouter.get('/reports/overall', AdminDashboardController.getOverallReport);

// Admin Billing Module Routes
adminRouter.get('/billing/overview', BillingController.getOverview);
adminRouter.get('/billing/rates', BillingController.getRateMaster);
adminRouter.post('/billing/rates', BillingController.upsertRate);
adminRouter.get('/billing/rates/boq-sync-preview', BillingController.previewBoqRateSync);
adminRouter.post('/billing/rates/boq-sync-apply', BillingController.applyBoqRateSync);
adminRouter.get('/billing/rates/history', BillingController.getRateHistory);
adminRouter.get('/billing/register', BillingController.getRegister);
adminRouter.get('/billing/register/:entryId/detail', BillingController.getRegisterDetail);
adminRouter.get('/billing/reports', BillingController.getBillingReports);
adminRouter.get('/billing/statements', BillingController.listStatements);
adminRouter.get('/billing/statements/:id', BillingController.getStatementById);
adminRouter.post('/billing/statements/preview-period', BillingController.previewPeriod);
adminRouter.post('/billing/statements/preview-selection', BillingController.previewSelection);
adminRouter.post('/billing/statements/draft', BillingController.createDraftStatement);
adminRouter.post('/billing/statements/:id/finalize', BillingController.finalizeStatement);
adminRouter.patch('/billing/statements/:id/remove-entry', BillingController.removeEntryFromDraft);
adminRouter.patch('/billing/statements/:id/boq-remarks', BillingController.updateStatementBoqRemarks);
adminRouter.delete('/billing/statements/:id/draft', BillingController.cancelDraftStatement);

// Admin RFI Management Module Routes
adminRouter.get('/rfis', AdminRfiController.list);
adminRouter.get('/rfis/:id', AdminRfiController.getDetail);
adminRouter.put('/rfis/:id', AdminRfiController.update);

// Contractor Billing & IE Submission Management Routes
adminRouter.get('/billing/ie-submissions', BillingController.listIeSubmissions);
adminRouter.post('/billing/ie-submissions', handleIeDocUpload, BillingController.submitBillToIe);
adminRouter.get('/billing/ie-submissions/:id/history', BillingController.getIeSubmissionHistory);
adminRouter.patch('/billing/ie-submissions/:id/response', handleIeDocUpload, BillingController.updateIeResponse);
adminRouter.get('/billing/ie-documents/export', BillingController.listIeDocumentsExport);
adminRouter.get('/billing/ie-documents/:docId/file', BillingController.getIeDocumentFile);
