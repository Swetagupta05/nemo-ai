import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { AppError } from './errorHandler';

export interface AuthPayload {
  sub: string;
  email: string;
  isDemo?: boolean;
  jti?: string;
  exp?: number;
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  isDemo?: boolean;
  authToken?: string;
}

const revokedHashCache = new Set<string>();

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signToken(payload: Omit<AuthPayload, 'jti' | 'exp'>): string {
  return jwt.sign(
    { ...payload, jti: crypto.randomUUID() },
    env.JWT_SECRET,
    {
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    }
  );
}

export async function revokeToken(token: string, userId: string): Promise<void> {
  const tokenHash = hashToken(token);
  revokedHashCache.add(tokenHash);
  const decoded = jwt.decode(token) as AuthPayload | null;
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await prisma.revokedToken.upsert({
    where: { tokenHash },
    update: { expiresAt },
    create: {
      tokenHash,
      userId,
      expiresAt,
    },
  });
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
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

    const tokenHash = hashToken(token);
    if (revokedHashCache.has(tokenHash)) {
      next(new AppError('Session has been logged out. Please sign in again.', 401, 'SESSION_REVOKED'));
      return;
    }

    const revokedRecord = await prisma.revokedToken.findUnique({
      where: { tokenHash },
      select: { id: true },
    });
    if (revokedRecord) {
      revokedHashCache.add(tokenHash);
      next(new AppError('Session has been logged out. Please sign in again.', 401, 'SESSION_REVOKED'));
      return;
    }

    req.userId = decoded.sub;
    req.userEmail = decoded.email;
    req.isDemo = Boolean(decoded.isDemo);
    req.authToken = token;
    next();
  } catch {
    next(new AppError('Session expired or invalid. Please log in again.', 401, 'UNAUTHORIZED'));
  }
}
