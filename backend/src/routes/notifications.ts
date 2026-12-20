import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';

const router = Router();

const prefsSchema = z.object({
  monthlyBudgetReminders: z.boolean().optional(),
  savingsGoalReminders: z.boolean().optional(),
  spendingLimitAlerts: z.boolean().optional(),
  monthlySummaryEnabled: z.boolean().optional(),
  quietHoursStart: z.string().nullable().optional(),
  quietHoursEnd: z.string().nullable().optional(),
});

router.get('/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    let preferences = await prisma.notificationPreference.findUnique({
      where: { userId: req.userId! },
    });
    if (!preferences) {
      preferences = await prisma.notificationPreference.create({
        data: { userId: req.userId! },
      });
    }
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

router.put('/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const data = prefsSchema.parse(req.body);
    const preferences = await prisma.notificationPreference.upsert({
      where: { userId: req.userId! },
      update: data,
      create: {
        userId: req.userId!,
        ...data,
      },
    });
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

export default router;
