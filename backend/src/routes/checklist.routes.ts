import { Router } from 'express';
import { ChecklistController } from '../controllers/checklist.controller';
import { authenticateJwt, requireTeamLeadOrAdmin } from '../middleware/auth.middleware';

export const checklistRouter = Router({ mergeParams: true });
checklistRouter.use(authenticateJwt, requireTeamLeadOrAdmin);

checklistRouter.get('/template', ChecklistController.getTemplate);
checklistRouter.post('/', ChecklistController.submitChecklist);
checklistRouter.put('/', ChecklistController.updateChecklist);
