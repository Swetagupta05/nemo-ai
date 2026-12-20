import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getMonthBounds, roundMoney } from '../services/financeEngine';

const router = Router();

const transactionSchema = z.object({
  type: z.enum(['expense', 'income', 'refund', 'transfer']).default('expense'),
  amount: z.coerce.number().positive('Amount must be greater than zero.'),
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(160),
  merchant: z.string().trim().max(100).nullable().optional(),
  occurredAt: z.string().min(1),
  isRecurring: z.boolean().optional().default(false),
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const monthKey = typeof req.query.monthKey === 'string' ? req.query.monthKey : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 50)));

    const where: Record<string, unknown> = { userId: req.userId! };
    if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
      const { start, end } = getMonthBounds(monthKey);
      where.occurredAt = { gte: start, lt: end };
    }
    if (category && category !== 'All') {
      where.category = category;
    }
    if (type && type !== 'all') {
      where.type = type;
    }
    if (search) {
      where.description = { contains: search };
    }

    const [total, transactions] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      transactions,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = transactionSchema.parse(req.body);
    const occurredAt = new Date(body.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) {
      throw new AppError('Invalid transaction date.', 400, 'INVALID_DATE');
    }

    const transaction = await prisma.transaction.create({
      data: {
        userId: req.userId!,
        type: body.type,
        amount: roundMoney(body.amount),
        category: body.category,
        description: body.description,
        merchant: body.merchant ?? null,
        occurredAt,
        isRecurring: body.isRecurring,
        sourceType: 'manual',
      },
    });

    res.status(201).json({ transaction });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.transaction.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Transaction not found.', 404, 'NOT_FOUND');
    }

    const body = transactionSchema.partial().parse(req.body);
    const updateData: Record<string, unknown> = {};
    if (body.type !== undefined) updateData.type = body.type;
    if (body.amount !== undefined) updateData.amount = roundMoney(body.amount);
    if (body.category !== undefined) updateData.category = body.category;
    if (body.description !== undefined) updateData.description = body.description;
    if (body.merchant !== undefined) updateData.merchant = body.merchant;
    if (body.occurredAt !== undefined) {
      const dt = new Date(body.occurredAt);
      if (Number.isNaN(dt.getTime())) throw new AppError('Invalid date.', 400, 'INVALID_DATE');
      updateData.occurredAt = dt;
    }
    if (body.isRecurring !== undefined) updateData.isRecurring = body.isRecurring;

    const transaction = await prisma.transaction.update({
      where: { id: existing.id },
      data: updateData,
    });
    res.json({ transaction });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.transaction.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Transaction not found.', 404, 'NOT_FOUND');
    }
    await prisma.transaction.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
