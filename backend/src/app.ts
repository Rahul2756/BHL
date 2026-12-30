import express, { Application } from 'express';
import cors from 'cors';
import { config } from './config/env';
import { authRouter } from './routes/auth.routes';
import { workEntryRouter } from './routes/workEntry.routes';
import { adminRouter } from './routes/admin.routes';
import { rfiRouter } from './routes/rfi.routes';
import { MasterController } from './controllers/master.controller';
import { authenticateJwt } from './middleware/auth.middleware';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

export function createApp(): Application {
  const app = express();

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('CORS origin not allowed'), false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    })
  );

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
