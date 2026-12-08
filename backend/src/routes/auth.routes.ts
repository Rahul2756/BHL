import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthController } from '../controllers/auth.controller';
import { authenticateJwt } from '../middleware/auth.middleware';

export const authRouter = Router();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 15 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many sign-in attempts. Please wait 15 minutes before trying again.',
  },
});

authRouter.post('/login', loginRateLimiter, AuthController.login);
authRouter.get('/me', authenticateJwt, AuthController.getMe);
authRouter.post('/logout', authenticateJwt, AuthController.logout);
