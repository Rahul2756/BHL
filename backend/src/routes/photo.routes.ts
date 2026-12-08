import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { PhotoController } from '../controllers/photo.controller';
import { authenticateJwt, requireTeamLeadOrAdmin } from '../middleware/auth.middleware';

export const photoRouter = Router({ mergeParams: true });
photoRouter.use(authenticateJwt, requireTeamLeadOrAdmin);

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 5,
  },
});

const handleMulter = (req: Request, res: Response, next: NextFunction): void => {
  multerUpload.any()(req, res, (err: any) => {
    if (err) {
      res.status(400).json({
        success: false,
        error: err.message || 'Photo upload failed.',
      });
      return;
    }
    next();
  });
};

photoRouter.post('/', handleMulter, PhotoController.uploadPhotos);
photoRouter.post('/unavailable', PhotoController.submitUnavailableReason);
photoRouter.get('/', PhotoController.listPhotos);
photoRouter.get('/file/*', PhotoController.getPhotoFile);
