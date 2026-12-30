import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { RfiController } from '../controllers/rfi.controller';
import { MAX_RFI_FILE_SIZE_BYTES } from '../models';
import { authenticateJwt, requireTeamLeadOrAdmin } from '../middleware/auth.middleware';

export const rfiRouter = Router();
rfiRouter.use(authenticateJwt, requireTeamLeadOrAdmin);

const rfiUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RFI_FILE_SIZE_BYTES,
    files: 1,
  },
});

const handleRfiFileUpload = (req: Request, res: Response, next: NextFunction): void => {
  rfiUpload.single('document')(req, res, (err: any) => {
    if (err) {
      res.status(400).json({
        success: false,
        error: err.message || 'RFI document upload failed.',
      });
      return;
    }
    next();
  });
};

rfiRouter.post('/extract', handleRfiFileUpload, RfiController.extractPage1);
rfiRouter.get('/check-duplicate', RfiController.checkDuplicate);
rfiRouter.get('/', RfiController.list);
rfiRouter.post('/', handleRfiFileUpload, RfiController.create);
rfiRouter.get('/:id', RfiController.getById);
rfiRouter.put('/:id', RfiController.update);
rfiRouter.post('/:id/link-work-entry', RfiController.linkWorkEntry);
rfiRouter.get('/:id/document', RfiController.streamDocument);
rfiRouter.get('/:id/preview', RfiController.streamPreview);
