import { Request, Response } from 'express';
import { validateLoginInput } from '../validators/auth.validator';
import { AuthService } from '../services/auth.service';
import { ensureDatabaseConnected } from '../config/db';
import mongoose from 'mongoose';

export class AuthController {
  public static async login(req: Request, res: Response): Promise<void> {
    const validation = validateLoginInput(req.body);
    if (!validation.isValid || !validation.identifier || !validation.password) {
      res.status(400).json({
        success: false,
        error: validation.error || 'Invalid login request.',
      });
      return;
    }

    if (mongoose.connection.readyState !== 1) {
      const ok = await ensureDatabaseConnected();
      if (!ok) {
        res.status(503).json({
          success: false,
          error:
            'Database connection is currently unavailable; reconnecting to MongoDB. Please try again in a few seconds.',
        });
        return;
      }
    }

    try {
      const result = await AuthService.authenticateUser(
        validation.identifier,
        validation.password
      );
      res.status(200).json({
        success: true,
        message: 'Login successful.',
        data: result,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Authentication failed.';
      if (message.toLowerCase().includes('inactive')) {
        res.status(403).json({ success: false, error: message });
        return;
      }
      res.status(401).json({ success: false, error: message });
    }
  }

  public static async getMe(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required.' });
      return;
    }
    res.status(200).json({ success: true, data: { user: req.user } });
  }

  public static async logout(_req: Request, res: Response): Promise<void> {
    res.status(200).json({
      success: true,
      message: 'Signed out successfully.',
    });
  }
}
