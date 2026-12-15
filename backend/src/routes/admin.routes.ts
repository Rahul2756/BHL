import { Router } from 'express';
import { AdminDashboardController } from '../controllers/adminDashboard.controller';
import { authenticateJwt, requireAdmin } from '../middleware/auth.middleware';

export const adminRouter = Router();

// Strictly restricted to authenticated Admin users
adminRouter.use(authenticateJwt, requireAdmin);

adminRouter.get('/executive-summary', AdminDashboardController.getExecutiveSummary);
adminRouter.get('/daily-analytics', AdminDashboardController.getDailyAnalytics);
adminRouter.get('/spatial-alignment', AdminDashboardController.getSpatialAlignment);
adminRouter.get('/chainage-logs', AdminDashboardController.getChainageLogs);
adminRouter.get('/chainage-logs/:id/detail', AdminDashboardController.getChainageLogDetail);
adminRouter.get('/dpr', AdminDashboardController.getDprReport);
adminRouter.get('/field-submissions', AdminDashboardController.getFieldSubmissions);
adminRouter.get('/reports/single-day', AdminDashboardController.getSingleDayReport);
adminRouter.get('/reports/overall', AdminDashboardController.getOverallReport);
