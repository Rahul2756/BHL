import { Router } from 'express';
import { AdminDashboardController } from '../controllers/adminDashboard.controller';
import { authenticateJwt, requireAdmin } from '../middleware/auth.middleware';

export const adminRouter = Router();

// Strictly restricted to authenticated Admin users
adminRouter.use(authenticateJwt, requireAdmin);

adminRouter.get('/executive-summary', AdminDashboardController.getExecutiveSummary);
adminRouter.get('/daily-analytics', AdminDashboardController.getDailyAnalytics);
