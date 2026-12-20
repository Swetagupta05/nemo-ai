import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { roundMoney } from '../services/financeEngine';

const router = Router();

const goalSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(100),
  targetAmount: z.coerce.number().positive('Target amount must be greater than zero.'),
  currentAmount: z.coerce.number().min(0).optional().default(0),
  targetDate: z.string().nullable().optional(),
  category: z.string().trim().max(60).optional().default('General'),
});

const contributionSchema = z.object({
  amount: z.coerce.number().positive('Contribution must be greater than zero.'),
  note: z.string().trim().max(140).nullable().optional(),
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const goals = await prisma.savingsGoal.findMany({
      where: { userId: req.userId! },
      include: {
        contributions: {
          orderBy: { contributedAt: 'desc' },
          take: 5,
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ goals });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = goalSchema.parse(req.body);
    let targetDate: Date | null = null;
    if (body.targetDate) {
      targetDate = new Date(body.targetDate);
      if (Number.isNaN(targetDate.getTime())) {
        throw new AppError('Invalid target date.', 400, 'INVALID_DATE');
      }
    }

    const status = body.currentAmount >= body.targetAmount ? 'completed' : 'active';
    const goal = await prisma.savingsGoal.create({
      data: {
        userId: req.userId!,
        title: body.title,
        targetAmount: roundMoney(body.targetAmount),
        currentAmount: roundMoney(body.currentAmount),
        targetDate,
        category: body.category,
        status,
      },
    });
    res.status(201).json({ goal });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.savingsGoal.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Savings goal not found.', 404, 'NOT_FOUND');
    }

    const body = goalSchema.partial().parse(req.body);
    const nextCurrent = body.currentAmount !== undefined ? roundMoney(body.currentAmount) : existing.currentAmount;
    const nextTarget = body.targetAmount !== undefined ? roundMoney(body.targetAmount) : existing.targetAmount;

    const goal = await prisma.savingsGoal.update({
      where: { id: existing.id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.targetAmount !== undefined ? { targetAmount: nextTarget } : {}),
        ...(body.currentAmount !== undefined ? { currentAmount: nextCurrent } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.targetDate !== undefined
          ? { targetDate: body.targetDate ? new Date(body.targetDate) : null }
          : {}),
        status: nextCurrent >= nextTarget ? 'completed' : 'active',
      },
    });
    res.json({ goal });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/contributions', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.savingsGoal.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Savings goal not found.', 404, 'NOT_FOUND');
    }

    const body = contributionSchema.parse(req.body);
    const added = roundMoney(body.amount);
    const newAmount = roundMoney(existing.currentAmount + added);
    const newStatus = newAmount >= existing.targetAmount ? 'completed' : 'active';

    const [contribution, goal] = await prisma.$transaction([
      prisma.savingsContribution.create({
        data: {
          userId: req.userId!,
          goalId: existing.id,
          amount: added,
          note: body.note ?? null,
        },
      }),
      prisma.savingsGoal.update({
        where: { id: existing.id },
        data: {
          currentAmount: newAmount,
          status: newStatus,
        },
      }),
    ]);

    res.status(201).json({ contribution, goal });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.savingsGoal.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Savings goal not found.', 404, 'NOT_FOUND');
    }
    await prisma.savingsGoal.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
