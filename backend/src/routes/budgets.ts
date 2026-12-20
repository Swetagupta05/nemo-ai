import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getFinancialSummary, getMonthKey, roundMoney } from '../services/financeEngine';

const router = Router();

const budgetSchema = z.object({
  category: z.string().trim().min(1).max(60),
  monthlyLimit: z.coerce.number().positive('Monthly limit must be greater than zero.'),
  monthKey: z.string().regex(/^\d{4}-\d{2}$|^DEFAULT$/).optional(),
  alertThreshold: z.coerce.number().int().min(10).max(100).optional().default(80),
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const monthKey = typeof req.query.monthKey === 'string' ? req.query.monthKey : getMonthKey();
    const summary = await getFinancialSummary(req.userId!, monthKey);
    res.json({
      monthKey: summary.monthKey,
      currency: summary.currency,
      overallBudget: summary.overallBudget,
      budgets: summary.budgets,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = budgetSchema.parse(req.body);
    const monthKey = body.monthKey ?? getMonthKey();
    const category = body.category.toUpperCase() === 'OVERALL' ? 'OVERALL' : body.category;

    const budget = await prisma.budget.upsert({
      where: {
        userId_category_monthKey: {
          userId: req.userId!,
          category,
          monthKey,
        },
      },
      update: {
        monthlyLimit: roundMoney(body.monthlyLimit),
        alertThreshold: body.alertThreshold,
      },
      create: {
        userId: req.userId!,
        category,
        monthlyLimit: roundMoney(body.monthlyLimit),
        monthKey,
        alertThreshold: body.alertThreshold,
      },
    });

    res.status(201).json({ budget });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.budget.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Budget not found.', 404, 'NOT_FOUND');
    }

    const body = budgetSchema.partial().parse(req.body);
    const budget = await prisma.budget.update({
      where: { id: existing.id },
      data: {
        ...(body.monthlyLimit !== undefined ? { monthlyLimit: roundMoney(body.monthlyLimit) } : {}),
        ...(body.alertThreshold !== undefined ? { alertThreshold: body.alertThreshold } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
      },
    });
    res.json({ budget });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.budget.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Budget not found.', 404, 'NOT_FOUND');
    }
    await prisma.budget.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
