import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { parseJsonSafe, roundMoney } from '../services/financeEngine';

export const profileRouter = Router();
export const financialProfileRouter = Router();

const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  ageRange: z.string().trim().max(30).nullable().optional(),
  employmentStatus: z.string().trim().max(60).nullable().optional(),
  occupation: z.string().trim().max(80).nullable().optional(),
  currency: z.string().trim().min(3).max(5).optional(),
});

profileRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const profile = await prisma.profile.findUnique({ where: { userId: req.userId! } });
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

profileRouter.patch('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const data = profileUpdateSchema.parse(req.body);
    const profile = await prisma.profile.upsert({
      where: { userId: req.userId! },
      update: data,
      create: {
        userId: req.userId!,
        name: data.name ?? 'Nemo User',
        ageRange: data.ageRange ?? null,
        employmentStatus: data.employmentStatus ?? null,
        occupation: data.occupation ?? null,
        currency: data.currency ?? 'INR',
      },
    });
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

const financialProfileSchema = z.object({
  onboardingCompleted: z.boolean().optional(),
  onboardingStep: z.number().int().min(0).max(10).optional(),
  monthlyIncomeEstimate: z.coerce.number().min(0).optional(),
  primaryIncomeSource: z.string().trim().max(100).nullable().optional(),
  additionalIncomeSources: z.array(z.string().trim().max(100)).optional(),
  payFrequency: z.enum(['monthly', 'biweekly', 'weekly', 'annual', 'irregular']).optional(),
  nextPayDate: z.string().nullable().optional(),
  baselineExpenses: z.record(z.string(), z.coerce.number().min(0)).optional(),
  currentSavings: z.coerce.number().min(0).optional(),
  existingDebt: z.coerce.number().min(0).optional(),
  monthlyDebtRepayment: z.coerce.number().min(0).optional(),
  otherCommitments: z.coerce.number().min(0).optional(),
  goals: z.array(z.string().trim()).optional(),
  challenges: z.array(z.string().trim()).optional(),
  openingBalance: z.coerce.number().nullable().optional(),
});

function formatFinancialProfile(fp: NonNullable<Awaited<ReturnType<typeof prisma.financialProfile.findUnique>>>) {
  return {
    id: fp.id,
    userId: fp.userId,
    onboardingCompleted: fp.onboardingCompleted,
    onboardingStep: fp.onboardingStep,
    monthlyIncomeEstimate: fp.monthlyIncomeEstimate,
    primaryIncomeSource: fp.primaryIncomeSource,
    additionalIncomeSources: parseJsonSafe<string[]>(fp.additionalIncomeSources, []),
    payFrequency: fp.payFrequency,
    nextPayDate: fp.nextPayDate ? fp.nextPayDate.toISOString() : null,
    baselineExpenses: parseJsonSafe<Record<string, number>>(fp.baselineExpensesJson, {}),
    currentSavings: fp.currentSavings,
    existingDebt: fp.existingDebt,
    monthlyDebtRepayment: fp.monthlyDebtRepayment,
    otherCommitments: fp.otherCommitments,
    goals: parseJsonSafe<string[]>(fp.goalsJson, []),
    challenges: parseJsonSafe<string[]>(fp.challengesJson, []),
    openingBalance: fp.openingBalance,
    updatedAt: fp.updatedAt.toISOString(),
  };
}

financialProfileRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    let fp = await prisma.financialProfile.findUnique({ where: { userId: req.userId! } });
    if (!fp) {
      fp = await prisma.financialProfile.create({ data: { userId: req.userId! } });
    }
    res.json({ financialProfile: formatFinancialProfile(fp) });
  } catch (err) {
    next(err);
  }
});

financialProfileRouter.put('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const body = financialProfileSchema.parse(req.body);
    const updateData: Record<string, unknown> = {};

    if (body.onboardingCompleted !== undefined) updateData.onboardingCompleted = body.onboardingCompleted;
    if (body.onboardingStep !== undefined) updateData.onboardingStep = body.onboardingStep;
    if (body.monthlyIncomeEstimate !== undefined) updateData.monthlyIncomeEstimate = roundMoney(body.monthlyIncomeEstimate);
    if (body.primaryIncomeSource !== undefined) updateData.primaryIncomeSource = body.primaryIncomeSource;
    if (body.additionalIncomeSources !== undefined) updateData.additionalIncomeSources = JSON.stringify(body.additionalIncomeSources);
    if (body.payFrequency !== undefined) updateData.payFrequency = body.payFrequency;
    if (body.nextPayDate !== undefined) updateData.nextPayDate = body.nextPayDate ? new Date(body.nextPayDate) : null;
    if (body.baselineExpenses !== undefined) updateData.baselineExpensesJson = JSON.stringify(body.baselineExpenses);
    if (body.currentSavings !== undefined) updateData.currentSavings = roundMoney(body.currentSavings);
    if (body.existingDebt !== undefined) updateData.existingDebt = roundMoney(body.existingDebt);
    if (body.monthlyDebtRepayment !== undefined) updateData.monthlyDebtRepayment = roundMoney(body.monthlyDebtRepayment);
    if (body.otherCommitments !== undefined) updateData.otherCommitments = roundMoney(body.otherCommitments);
    if (body.goals !== undefined) updateData.goalsJson = JSON.stringify(body.goals);
    if (body.challenges !== undefined) updateData.challengesJson = JSON.stringify(body.challenges);
    if (body.openingBalance !== undefined) updateData.openingBalance = body.openingBalance === null ? null : roundMoney(body.openingBalance);

    const fp = await prisma.financialProfile.upsert({
      where: { userId: req.userId! },
      update: updateData,
      create: {
        userId: req.userId!,
        ...updateData,
      },
    });

    res.json({ financialProfile: formatFinancialProfile(fp) });
  } catch (err) {
    next(err);
  }
});
