import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { User } from '../models';

export interface AuthUserPayload {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: 'admin' | 'team_lead';
  status: 'active' | 'inactive';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
    }
  }
}

export async function authenticateJwt(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in.',
    });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({
      success: false,
      error: 'Authentication token is missing.',
    });
    return;
  }

  try {
    const decoded = AuthService.verifyToken(token);
    const user = await User.findById(decoded.userId).lean();

    if (!user) {
      res.status(401).json({
        success: false,
        error: 'Session invalid or user no longer exists.',
      });
      return;
    }

    if (user.status !== 'active') {
      res.status(403).json({
        success: false,
        error: 'Account is inactive. Contact your administrator.',
      });
      return;
    }

    req.user = {
      id: user._id.toString(),
      fullName: user.fullName,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status,
    };

    next();
  } catch {
    res.status(401).json({
      success: false,
      error: 'Session expired or invalid token. Please sign in again.',
    });
  }
}

export function requireTeamLeadOrAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  if (!['team_lead', 'admin'].includes(req.user.role)) {
    res.status(403).json({ success: false, error: 'Forbidden: Unauthorized role.' });
    return;
  }
  next();
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: 'Forbidden: Administrator privileges are required to access this resource.',
    });
    return;
  }
  next();
}
