import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AppError } from './errorHandler';

export interface AuthPayload {
  sub: string;
  email: string;
  isDemo?: boolean;
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  isDemo?: boolean;
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    return;
  }

  const token = header.slice(7).trim();
  if (!token) {
    next(new AppError('Authentication token missing.', 401, 'UNAUTHORIZED'));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthPayload;
    if (!decoded.sub) {
      next(new AppError('Invalid authentication token.', 401, 'UNAUTHORIZED'));
      return;
    }
    req.userId = decoded.sub;
    req.userEmail = decoded.email;
    req.isDemo = Boolean(decoded.isDemo);
    next();
  } catch {
    next(new AppError('Session expired or invalid. Please log in again.', 401, 'UNAUTHORIZED'));
  }
}
