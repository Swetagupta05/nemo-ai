import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response, Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth, revokeToken, signToken } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { seedDemoDataForUser } from '../services/demoSeed';
import { evaluatePasswordPolicy } from '../utils/passwordPolicy';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

// Pre-computed dummy bcrypt hash so unknown-email logins perform comparable hashing work
const DUMMY_BCRYPT_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7H4Q4E9t7oW7V1a6nF1c2V9B7nR4O1S';

const UNIFIED_LOGIN_ERROR =
  "We couldn't sign you in. Check your email and password, or create an account if you're new to Nemo.";

const registerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  name: z.string().trim().min(1, 'Name is required.').max(80),
  currency: z.string().trim().min(3).max(5).optional().default('INR'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

router.post('/register', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = registerSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();

    const policy = evaluatePasswordPolicy(body.password, email, body.name);
    if (!policy.valid) {
      throw new AppError(policy.errors[0], 400, 'WEAK_PASSWORD', policy.errors);
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(body.password, 12);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        isDemo: false,
        profile: {
          create: {
            name: body.name,
            currency: body.currency.toUpperCase(),
          },
        },
        financialProfile: {
          create: {
            onboardingCompleted: false,
            onboardingStep: 0,
          },
        },
        notificationPreference: {
          create: {},
        },
      },
      include: {
        profile: true,
        financialProfile: true,
      },
    });

    const token = signToken({ sub: user.id, email: user.email, isDemo: false });

    res.status(201).json({
      token,
      user: {
        id: user.id,
        email: user.email,
        isDemo: user.isDemo,
        profile: user.profile,
        financialProfile: user.financialProfile,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = loginSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
      include: { profile: true, financialProfile: true },
    });

    if (!user) {
      await bcrypt.compare(body.password, DUMMY_BCRYPT_HASH);
      throw new AppError(UNIFIED_LOGIN_ERROR, 401, 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError(UNIFIED_LOGIN_ERROR, 401, 'INVALID_CREDENTIALS');
    }

    const token = signToken({ sub: user.id, email: user.email, isDemo: user.isDemo });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        isDemo: user.isDemo,
        profile: user.profile,
        financialProfile: user.financialProfile,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/demo', authLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const demoEmail = 'demo@nemo.finance';
    let user = await prisma.user.findUnique({
      where: { email: demoEmail },
      include: { profile: true, financialProfile: true },
    });

    if (!user) {
      const passwordHash = await bcrypt.hash('demo-nemo-2026-sample', 10);
      user = await prisma.user.create({
        data: {
          email: demoEmail,
          passwordHash,
          isDemo: true,
          profile: {
            create: {
              name: 'Aarav (Demo)',
              ageRange: '25-34',
              employmentStatus: 'Employed full-time',
              occupation: 'Product Designer',
              currency: 'INR',
            },
          },
          financialProfile: {
            create: {
              onboardingCompleted: true,
              onboardingStep: 6,
            },
          },
          notificationPreference: { create: {} },
        },
        include: { profile: true, financialProfile: true },
      });
      await seedDemoDataForUser(user.id);
      user = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        include: { profile: true, financialProfile: true },
      });
    }

    const token = signToken({ sub: user.id, email: user.email, isDemo: true });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        isDemo: true,
        profile: user.profile,
        financialProfile: user.financialProfile,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      include: {
        profile: true,
        financialProfile: true,
        notificationPreference: true,
      },
    });

    if (!user) {
      throw new AppError('User account not found.', 404, 'NOT_FOUND');
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        isDemo: user.isDemo,
        profile: user.profile,
        financialProfile: user.financialProfile,
        notificationPreference: user.notificationPreference,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (req.authToken && req.userId) {
      await revokeToken(req.authToken, req.userId);
    }
    res.json({ ok: true, message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
});

export default router;
