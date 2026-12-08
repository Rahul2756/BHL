import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models';
import { config } from '../config/env';

export interface TokenPayload {
  userId: string;
  username: string;
  email: string;
  role: 'admin' | 'team_lead';
}

export interface AuthenticatedUserView {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: 'admin' | 'team_lead';
  status: 'active' | 'inactive';
  lastLoginAt?: Date | null;
}

export interface LoginResult {
  user: AuthenticatedUserView;
  token: string;
  expiresIn: string;
}

export class AuthService {
  public static async hashPassword(password: string): Promise<string> {
    const salt = await bcrypt.genSalt(12);
    return bcrypt.hash(password, salt);
  }

  public static async comparePassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  public static generateToken(payload: TokenPayload): string {
    return jwt.sign(
      {
        userId: payload.userId,
        username: payload.username,
        email: payload.email,
        role: payload.role,
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn as any }
    );
  }

  public static verifyToken(token: string): TokenPayload {
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    if (!decoded || !decoded.userId || !decoded.email || !decoded.role) {
      throw new Error('Invalid token payload.');
    }
    return {
      userId: String(decoded.userId),
      username: String(decoded.username || decoded.email),
      email: String(decoded.email),
      role: decoded.role as 'admin' | 'team_lead',
    };
  }

  /**
   * Authenticates a user by username OR email against MongoDB only.
   * No hardcoded credentials, no fallback mock users, no public self-registration.
   */
  public static async authenticateUser(
    identifier: string,
    plaintextPassword: string
  ): Promise<LoginResult> {
    const normalized = identifier.trim().toLowerCase();
    const GENERIC_AUTH_ERROR = 'Invalid username/email or password.';

    const user = await User.findOne({
      $or: [{ email: normalized }, { username: normalized }],
    }).exec();

    if (!user) {
      throw new Error(GENERIC_AUTH_ERROR);
    }

    const isPasswordValid = await this.comparePassword(plaintextPassword, user.passwordHash);
    if (!isPasswordValid) {
      throw new Error(GENERIC_AUTH_ERROR);
    }

    if (user.status !== 'active') {
      throw new Error('Your account is inactive. Please contact the BFHL administrator.');
    }

    try {
      user.lastLoginAt = new Date();
      await user.save();
    } catch (err) {
      console.warn('[BFHL Auth] Failed to update lastLoginAt:', err);
    }

    const token = this.generateToken({
      userId: user._id.toString(),
      username: user.username,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        id: user._id.toString(),
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
        lastLoginAt: user.lastLoginAt,
      },
      token,
      expiresIn: config.jwtExpiresIn,
    };
  }
}
