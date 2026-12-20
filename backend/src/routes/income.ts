import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { roundMoney } from '../services/financeEngine';

const router = Router();

const incomeSchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than zero.'),
  source: z.string().trim().min(1, 'Income source is required.').max(100),
  frequency: z.enum(['monthly', 'biweekly', 'weekly', 'annual', 'one-time']).default('monthly'),
  receivedAt: z.string().min(1),
  notes: z.string().trim().max(240).nullable().optional(),
  isRecurring: z.boolean().optional().default(true),
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const incomes = await prisma.income.findMany({
      where: { userId: req.userId! },
      orderBy: { receivedAt: 'desc' },
    });
    res.json({ incomes });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = incomeSchema.parse(req.body);
    const receivedAt = new Date(body.receivedAt);
    if (Number.isNaN(receivedAt.getTime())) {
      throw new AppError('Invalid received date.', 400, 'INVALID_DATE');
    }

    const income = await prisma.income.create({
      data: {
        userId: req.userId!,
        amount: roundMoney(body.amount),
        source: body.source,
        frequency: body.frequency,
        receivedAt,
        notes: body.notes ?? null,
        isRecurring: body.frequency === 'one-time' ? false : body.isRecurring,
      },
    });
    res.status(201).json({ income });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.income.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Income record not found.', 404, 'NOT_FOUND');
    }

    const body = incomeSchema.partial().parse(req.body);
    const updateData: Record<string, unknown> = {};
    if (body.amount !== undefined) updateData.amount = roundMoney(body.amount);
    if (body.source !== undefined) updateData.source = body.source;
    if (body.frequency !== undefined) updateData.frequency = body.frequency;
    if (body.receivedAt !== undefined) {
      const dt = new Date(body.receivedAt);
      if (Number.isNaN(dt.getTime())) throw new AppError('Invalid date.', 400, 'INVALID_DATE');
      updateData.receivedAt = dt;
    }
    if (body.notes !== undefined) updateData.notes = body.notes;
    if (body.isRecurring !== undefined) updateData.isRecurring = body.isRecurring;

    const income = await prisma.income.update({
      where: { id: existing.id },
      data: updateData,
    });
    res.json({ income });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.income.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Income record not found.', 404, 'NOT_FOUND');
    }
    await prisma.income.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
