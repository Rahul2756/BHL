import { Router } from 'express';
import { WorkEntryController } from '../controllers/workEntry.controller';
import { authenticateJwt, requireTeamLeadOrAdmin } from '../middleware/auth.middleware';
import { photoRouter } from './photo.routes';
import { checklistRouter } from './checklist.routes';

export const workEntryRouter = Router();
workEntryRouter.use(authenticateJwt, requireTeamLeadOrAdmin);

workEntryRouter.use('/:entryId/photos', photoRouter);
workEntryRouter.use('/:entryId/checklist', checklistRouter);

workEntryRouter.get('/dashboard-summary', WorkEntryController.getDashboardSummary);
workEntryRouter.post('/verify-gps', WorkEntryController.verifyGps);
workEntryRouter.post('/', WorkEntryController.createEntry);
workEntryRouter.get('/', WorkEntryController.listEntries);
workEntryRouter.get('/:id', WorkEntryController.getEntryById);
workEntryRouter.put('/:id', WorkEntryController.updateEntry);
workEntryRouter.get('/:id/audit-logs', WorkEntryController.getAuditLogs);
workEntryRouter.delete('/:id', WorkEntryController.archiveEntry);
