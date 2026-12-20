import { NextFunction, Response, Router } from 'express';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { getDailyCheckInAndMilestones, getFinancialSummary } from '../services/financeEngine';
import { generateInsights } from '../services/insightsEngine';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const monthKey = typeof req.query.monthKey === 'string' ? req.query.monthKey : undefined;
    const [summary, checkInData, recentTransactions, user] = await Promise.all([
      getFinancialSummary(req.userId!, monthKey),
      getDailyCheckInAndMilestones(req.userId!, monthKey),
      prisma.transaction.findMany({
        where: { userId: req.userId! },
        orderBy: { occurredAt: 'desc' },
        take: 6,
      }),
      prisma.user.findUnique({
        where: { id: req.userId! },
        include: { profile: true, financialProfile: true },
      }),
    ]);

    const insights = generateInsights(summary);

    res.json({
      user: {
        id: user?.id,
        email: user?.email,
        isDemo: user?.isDemo ?? false,
        name: user?.profile?.name ?? 'Friend',
        onboardingCompleted: user?.financialProfile?.onboardingCompleted ?? false,
      },
      summary,
      dailyCheckIn: checkInData.dailyCheckIn,
      milestones: checkInData.milestones,
      insights,
      recentTransactions,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
