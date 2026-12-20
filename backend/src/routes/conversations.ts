import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { parseJsonSafe } from '../services/financeEngine';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const conversations = await prisma.conversation.findMany({
      where: { userId: req.userId! },
      orderBy: { lastMessageAt: 'desc' },
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: { select: { messages: true } },
      },
    });

    res.json({
      conversations: conversations.map((c) => ({
        id: c.id,
        title: c.title,
        lastMessageAt: c.lastMessageAt.toISOString(),
        messageCount: c._count.messages,
        preview: c.messages[0]?.content ?? '',
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = z.object({ title: z.string().trim().max(80).optional() }).parse(req.body ?? {});
    const conversation = await prisma.conversation.create({
      data: {
        userId: req.userId!,
        title: body.title || 'New chat with Nemo',
      },
    });
    res.status(201).json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const conversation = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'NOT_FOUND');
    }

    res.json({
      conversation: {
        id: conversation.id,
        title: conversation.title,
        lastMessageAt: conversation.lastMessageAt.toISOString(),
        messages: conversation.messages.map((m) => {
          const parsedGrounding = parseJsonSafe<Record<string, unknown> | null>(m.groundingJson, null);
          const metrics = Array.isArray(parsedGrounding?.metrics) ? parsedGrounding.metrics : [];
          return {
            id: m.id,
            role: m.role,
            content: m.content,
            nemoState: m.nemoState,
            pendingAction: parseJsonSafe(m.pendingActionJson, null),
            grounding: parsedGrounding,
            metrics,
            createdAt: m.createdAt.toISOString(),
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), userId: req.userId! },
    });
    if (!existing) {
      throw new AppError('Conversation not found.', 404, 'NOT_FOUND');
    }
    await prisma.conversation.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
