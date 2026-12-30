import express, { Application } from 'express';
import { createCorsMiddleware } from './config/cors';
import { authRouter } from './routes/auth.routes';
import { workEntryRouter } from './routes/workEntry.routes';
import { adminRouter } from './routes/admin.routes';
import { rfiRouter } from './routes/rfi.routes';
import { MasterController } from './controllers/master.controller';
import { authenticateJwt } from './middleware/auth.middleware';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

export function createApp(): Application {
  const app = express();
  const corsMiddleware = createCorsMiddleware();

  // Respect X-Forwarded-* headers behind Vercel / reverse proxies (required by express-rate-limit)
  app.set('trust proxy', 1);

  // Mount CORS and explicit preflight handler before body parsers and all routes
  app.use(corsMiddleware);
  app.options('*', corsMiddleware);

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  app.get('/api/health', MasterController.health);
  app.use('/api/auth', authRouter);
  app.use('/api/work-entries', workEntryRouter);
  app.use('/api/rfis', rfiRouter);
  app.use('/api/admin', adminRouter);
  app.get('/api/project', authenticateJwt, MasterController.getProject);
  app.get('/api/activities', authenticateJwt, MasterController.listActivities);
  app.get('/api/pending-confirmations', authenticateJwt, MasterController.getPendingConfirmations);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
