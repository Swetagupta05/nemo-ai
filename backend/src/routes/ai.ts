import { NextFunction, Response, Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { generateNemoResponse } from '../services/aiAgent';
import { executeApprovedAction, PendingMutationAction } from '../services/aiTools';
import { assertResourceOwner } from '../utils/ownership';

const router = Router();

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

const chatSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().trim().min(1, 'Please enter a message.').max(1500),
});

router.post('/chat', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = chatSchema.parse(req.body);
    const userId = req.userId!;

    let conversation = null;
    if (body.conversationId) {
      conversation = assertResourceOwner(
        await prisma.conversation.findUnique({ where: { id: body.conversationId } }),
        userId,
        'Conversation'
      );
    }

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          userId,
          title: body.message.slice(0, 60),
          lastMessageAt: new Date(),
        },
      });
    }

    const userMsg = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        userId,
        role: 'user',
        content: body.message,
      },
    });

    const aiResult = await generateNemoResponse(userId, conversation.id, body.message);

    const groundingWithMetrics = {
      ...aiResult.grounding,
      ...(aiResult.metrics ? { metrics: aiResult.metrics } : {}),
    };

    const assistantMsg = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        userId,
        role: 'assistant',
        content: aiResult.reply,
        toolCallsJson: JSON.stringify(aiResult.toolCallsUsed),
        pendingActionJson: aiResult.pendingAction ? JSON.stringify(aiResult.pendingAction) : null,
        groundingJson: JSON.stringify(groundingWithMetrics),
        nemoState: aiResult.nemoState,
      },
    });

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date() },
    });

    res.json({
      conversationId: conversation.id,
      userMessage: userMsg,
      assistantMessage: {
        ...assistantMsg,
        intent: aiResult.intent,
        pendingAction: aiResult.pendingAction,
        grounding: aiResult.grounding,
        metrics: aiResult.metrics ?? [],
        suggestedFollowUps: aiResult.suggestedFollowUps,
      },
    });
  } catch (err) {
    next(err);
  }
});

const actionDecisionSchema = z.object({
  messageId: z.string().min(1),
  decision: z.enum(['approve', 'reject']),
});

router.post('/actions/confirm', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = actionDecisionSchema.parse(req.body);
    const msg = assertResourceOwner(
      await prisma.message.findUnique({ where: { id: body.messageId } }),
      req.userId!,
      'Pending action'
    );

    if (!msg.pendingActionJson) {
      throw new AppError('Pending action not found.', 404, 'NOT_FOUND');
    }

    const pendingAction = JSON.parse(msg.pendingActionJson) as PendingMutationAction;
    if (pendingAction.status !== 'pending') {
      throw new AppError(`This action has already been ${pendingAction.status}.`, 400, 'ALREADY_PROCESSED');
    }

    if (body.decision === 'reject') {
      pendingAction.status = 'rejected';
      await prisma.message.update({
        where: { id: msg.id },
        data: { pendingActionJson: JSON.stringify(pendingAction) },
      });

      const followUp = await prisma.message.create({
        data: {
          conversationId: msg.conversationId,
          userId: req.userId!,
          role: 'assistant',
          content: `Okay, I cancelled "${pendingAction.title}". Nothing was changed.`,
          nemoState: 'idle',
        },
      });

      res.json({ status: 'rejected', pendingAction, followUpMessage: followUp });
      return;
    }

    const execution = await executeApprovedAction(req.userId!, pendingAction);
    pendingAction.status = 'approved';

    await prisma.message.update({
      where: { id: msg.id },
      data: { pendingActionJson: JSON.stringify(pendingAction) },
    });

    const followUp = await prisma.message.create({
      data: {
        conversationId: msg.conversationId,
        userId: req.userId!,
        role: 'assistant',
        content: `Done! ${execution.message} Your dashboard and budgets have been updated.`,
        nemoState: 'success',
      },
    });

    res.json({
      status: 'approved',
      pendingAction,
      result: execution.result,
      followUpMessage: followUp,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
