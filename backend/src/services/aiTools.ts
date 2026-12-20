import { z } from 'zod';
import { prisma } from '../lib/prisma';
import {
  EXPENSE_CATEGORIES,
  getFinancialSummary,
  getMonthBounds,
  roundMoney,
} from './financeEngine';

export interface PendingMutationAction {
  actionId: string;
  type:
    | 'create_transaction'
    | 'update_transaction'
    | 'create_budget'
    | 'update_budget'
    | 'create_savings_goal'
    | 'update_financial_profile';
  title: string;
  description: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
}

export interface ToolExecutionOutput {
  toolName: string;
  data: unknown;
  pendingAction?: PendingMutationAction;
}

export const AI_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'getFinancialSummary',
      description: 'Get the user complete deterministic financial summary for a month including income, expenses, available cashflow, budgets, and savings goals.',
      parameters: {
        type: 'object',
        properties: {
          monthKey: { type: 'string', description: 'Optional YYYY-MM month key, defaults to current month.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getTransactions',
      description: 'List recent transactions for the user with optional category, type, or month filters.',
      parameters: {
        type: 'object',
        properties: {
          monthKey: { type: 'string' },
          category: { type: 'string' },
          type: { type: 'string', enum: ['expense', 'income', 'refund', 'transfer'] },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getCategorySpending',
      description: 'Get spending breakdown by category for a month.',
      parameters: {
        type: 'object',
        properties: { monthKey: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculateAvailableBalance',
      description: 'Calculate deterministic available balance and remaining monthly money after expenses and debt commitments.',
      parameters: {
        type: 'object',
        properties: { monthKey: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getMonthlyBudget',
      description: 'Get monthly overall and category budget limits, spending, remaining amounts, and status.',
      parameters: {
        type: 'object',
        properties: {
          monthKey: { type: 'string' },
          category: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getSavingsProgress',
      description: 'Get current savings, savings goals, targets, progress percentages, and remaining amounts.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getRecurringExpenses',
      description: 'Get recurring expenses, subscriptions, debt repayments, and monthly commitments.',
      parameters: {
        type: 'object',
        properties: { monthKey: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyzeAffordability',
      description: 'Deterministically analyze whether the user can afford a specific purchase amount based on monthly cashflow, category/overall budgets, and opening balance.',
      parameters: {
        type: 'object',
        properties: {
          amount: { type: 'number', description: 'Purchase amount' },
          itemLabel: { type: 'string', description: 'Item or purchase description' },
          category: { type: 'string', description: 'Optional category such as Shopping or Electronics' },
        },
        required: ['amount'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'simulateSavingsScenario',
      description: 'Deterministically simulate how saving an extra monthly amount affects the timeline of the user savings goals.',
      parameters: {
        type: 'object',
        properties: {
          extraMonthlyAmount: { type: 'number', description: 'Additional monthly savings amount' },
          goalTitle: { type: 'string', description: 'Optional specific goal title' },
        },
        required: ['extraMonthlyAmount'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'updateBudget',
      description: 'Propose creating or updating a monthly budget for a category or OVERALL. Returns a confirmation proposal; does NOT mutate until user approves.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Category name or OVERALL' },
          monthlyLimit: { type: 'number', description: 'Positive monthly limit amount' },
          monthKey: { type: 'string' },
        },
        required: ['category', 'monthlyLimit'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'createTransaction',
      description: 'Propose adding a new expense or income transaction. Requires user confirmation before saving.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['expense', 'income', 'refund'] },
          amount: { type: 'number' },
          category: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['type', 'amount', 'category', 'description'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'createSavingsGoal',
      description: 'Propose creating a new savings goal. Requires user confirmation before saving.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          targetAmount: { type: 'number' },
          category: { type: 'string' },
          targetDate: { type: 'string' },
        },
        required: ['title', 'targetAmount'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'updateFinancialProfile',
      description: 'Propose updating monthly income estimate, current savings, or debt repayment. Requires user confirmation before saving.',
      parameters: {
        type: 'object',
        properties: {
          monthlyIncomeEstimate: { type: 'number' },
          currentSavings: { type: 'number' },
          monthlyDebtRepayment: { type: 'number' },
        },
      },
    },
  },
] as const;

export async function runAiTool(
  userId: string,
  toolName: string,
  rawArgs: Record<string, unknown>
): Promise<ToolExecutionOutput> {
  const monthKey = typeof rawArgs.monthKey === 'string' ? rawArgs.monthKey : undefined;

  switch (toolName) {
    case 'getFinancialSummary': {
      const summary = await getFinancialSummary(userId, monthKey);
      return { toolName, data: summary };
    }

    case 'getTransactions': {
      const { start, end } = getMonthBounds(monthKey);
      const limit = Math.min(25, Math.max(1, Number(rawArgs.limit ?? 10)));
      const where: Record<string, unknown> = {
        userId,
        occurredAt: { gte: start, lt: end },
      };
      if (typeof rawArgs.category === 'string' && rawArgs.category.trim()) {
        where.category = rawArgs.category.trim();
      }
      if (typeof rawArgs.type === 'string' && rawArgs.type.trim()) {
        where.type = rawArgs.type.trim();
      }
      const rows = await prisma.transaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        take: limit,
      });
      return {
        toolName,
        data: {
          count: rows.length,
          transactions: rows.map((r) => ({
            id: r.id,
            type: r.type,
            amount: roundMoney(r.amount),
            category: r.category,
            description: r.description,
            occurredAt: r.occurredAt.toISOString(),
          })),
        },
      };
    }

    case 'getCategorySpending': {
      const summary = await getFinancialSummary(userId, monthKey);
      return {
        toolName,
        data: {
          monthKey: summary.monthKey,
          currency: summary.currency,
          totalExpenses: summary.totals.effectiveMonthlyExpenses,
          categories: summary.categoryBreakdown,
          previousMonthExpenses: summary.previousMonth.recordedExpenses,
        },
      };
    }

    case 'calculateAvailableBalance': {
      const summary = await getFinancialSummary(userId, monthKey);
      return {
        toolName,
        data: {
          monthKey: summary.monthKey,
          currency: summary.currency,
          availableThisMonth: summary.totals.availableThisMonth,
          availableBalance: summary.totals.availableBalance,
          basis: summary.dataFreshness.availableBalanceBasis,
          effectiveMonthlyIncome: summary.totals.effectiveMonthlyIncome,
          effectiveMonthlyExpenses: summary.totals.effectiveMonthlyExpenses,
          totalMonthlyCommitments: summary.totals.totalMonthlyCommitments,
          incomeBasis: summary.dataFreshness.incomeBasis,
          expenseBasis: summary.dataFreshness.expenseBasis,
        },
      };
    }

    case 'getMonthlyBudget': {
      const summary = await getFinancialSummary(userId, monthKey);
      const requestedCat = typeof rawArgs.category === 'string' ? rawArgs.category.trim().toLowerCase() : null;
      const filtered = requestedCat
        ? summary.budgets.filter((b) => b.category.toLowerCase() === requestedCat)
        : summary.budgets;
      return {
        toolName,
        data: {
          monthKey: summary.monthKey,
          currency: summary.currency,
          overallBudget: summary.overallBudget,
          categoryBudgets: filtered,
        },
      };
    }

    case 'getSavingsProgress': {
      const summary = await getFinancialSummary(userId, monthKey);
      return {
        toolName,
        data: {
          currency: summary.currency,
          currentSavings: summary.totals.currentSavings,
          totalTarget: summary.totals.totalSavingsGoalTarget,
          totalSavedInGoals: summary.totals.totalSavingsGoalSaved,
          goals: summary.savingsGoals,
        },
      };
    }

    case 'getRecurringExpenses': {
      const summary = await getFinancialSummary(userId, monthKey);
      return {
        toolName,
        data: {
          monthKey: summary.monthKey,
          currency: summary.currency,
          recurringExpensesTotal: summary.totals.recurringExpensesTotal,
          monthlyDebtRepayment: summary.totals.monthlyDebtRepayment,
          otherCommitments: summary.totals.otherCommitments,
          totalMonthlyCommitments: summary.totals.totalMonthlyCommitments,
          recurringItems: summary.recurringExpenses,
        },
      };
    }

    case 'analyzeAffordability': {
      const schema = z.object({
        amount: z.coerce.number().positive(),
        itemLabel: z.string().optional().default('this purchase'),
        category: z.string().optional().default('Shopping'),
      });
      const parsed = schema.parse(rawArgs);
      const summary = await getFinancialSummary(userId, monthKey);
      const { totals, budgets, overallBudget, dataFreshness, currency } = summary;
      const itemAmount = roundMoney(parsed.amount);

      if (dataFreshness.incomeBasis === 'missing' && dataFreshness.expenseBasis === 'missing') {
        return {
          toolName,
          data: {
            verdict: 'insufficient_data',
            currency,
            itemAmount,
            itemLabel: parsed.itemLabel,
            hasOpeningBalance: false,
          },
        };
      }

      const remainingAfterPurchase = roundMoney(totals.availableThisMonth - itemAmount);
      const targetBudget =
        budgets.find((b) => b.category.toLowerCase() === parsed.category.toLowerCase()) ??
        budgets.find((b) => b.category === 'Shopping') ??
        overallBudget;

      const budgetRemainingAfter = targetBudget
        ? roundMoney(targetBudget.remaining - itemAmount)
        : null;

      let verdict: 'comfortable' | 'tight' | 'exceeds_budget' | 'over_cashflow' = 'comfortable';
      if (remainingAfterPurchase < 0) {
        verdict = 'over_cashflow';
      } else if (budgetRemainingAfter !== null && budgetRemainingAfter < 0) {
        verdict = 'exceeds_budget';
      } else if (remainingAfterPurchase < totals.effectiveMonthlyIncome * 0.1) {
        verdict = 'tight';
      }

      return {
        toolName,
        data: {
          verdict,
          currency,
          monthKey: summary.monthKey,
          itemLabel: parsed.itemLabel,
          itemAmount,
          availableThisMonthBefore: totals.availableThisMonth,
          availableThisMonthAfter: remainingAfterPurchase,
          hasOpeningBalance: dataFreshness.hasOpeningBalance,
          availableBalance: totals.availableBalance,
          matchedBudgetCategory: targetBudget?.category ?? null,
          budgetRemainingBefore: targetBudget?.remaining ?? null,
          budgetRemainingAfter,
        },
      };
    }

    case 'simulateSavingsScenario': {
      const schema = z.object({
        extraMonthlyAmount: z.coerce.number().positive(),
        goalTitle: z.string().optional(),
      });
      const parsed = schema.parse(rawArgs);
      const summary = await getFinancialSummary(userId, monthKey);
      const extra = roundMoney(parsed.extraMonthlyAmount);
      const activeGoals = summary.savingsGoals.filter((g) => g.currentAmount < g.targetAmount);
      const goal = parsed.goalTitle
        ? activeGoals.find((g) => g.title.toLowerCase().includes(parsed.goalTitle!.toLowerCase())) ?? activeGoals[0]
        : activeGoals[0];

      // Baseline monthly savings pace: 20% of positive surplus or minimum 10% of income if surplus exists
      const surplus = Math.max(0, summary.totals.availableThisMonth);
      const baselineMonthlyPace = surplus > 0 ? roundMoney(Math.max(1000, Math.min(surplus, summary.totals.effectiveMonthlyIncome * 0.15))) : 0;
      const newMonthlyPace = roundMoney(baselineMonthlyPace + extra);
      const feasibleFromCashflow = surplus >= newMonthlyPace;

      if (!goal) {
        return {
          toolName,
          data: {
            hasGoal: false,
            currency: summary.currency,
            extraMonthlyAmount: extra,
            annualExtraSaved: roundMoney(extra * 12),
            availableThisMonth: summary.totals.availableThisMonth,
            feasibleFromCashflow: surplus >= extra,
          },
        };
      }

      const remainingNeeded = roundMoney(Math.max(0, goal.targetAmount - goal.currentAmount));
      const monthsBefore =
        baselineMonthlyPace > 0 ? Math.ceil(remainingNeeded / baselineMonthlyPace) : null;
      const monthsAfter = newMonthlyPace > 0 ? Math.ceil(remainingNeeded / newMonthlyPace) : null;
      const monthsSaved =
        monthsBefore !== null && monthsAfter !== null ? Math.max(0, monthsBefore - monthsAfter) : null;

      return {
        toolName,
        data: {
          hasGoal: true,
          currency: summary.currency,
          goalTitle: goal.title,
          remainingNeeded,
          extraMonthlyAmount: extra,
          baselineMonthlyPace,
          newMonthlyPace,
          monthsBefore,
          monthsAfter,
          monthsSaved,
          availableThisMonth: summary.totals.availableThisMonth,
          feasibleFromCashflow,
        },
      };
    }

    case 'createBudget':
    case 'updateBudget': {
      const schema = z.object({
        category: z.string().min(1),
        monthlyLimit: z.coerce.number().positive(),
        monthKey: z.string().optional(),
      });
      const parsed = schema.parse(rawArgs);
      const activeMonth = parsed.monthKey ?? getMonthBounds().monthKey;
      const normalizedCat =
        parsed.category.toUpperCase() === 'OVERALL'
          ? 'OVERALL'
          : EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === parsed.category.trim().toLowerCase()) ??
            parsed.category.trim();

      const existing = await prisma.budget.findFirst({
        where: {
          userId,
          category: normalizedCat,
          monthKey: { in: [activeMonth, 'DEFAULT'] },
        },
      });

      const pendingAction: PendingMutationAction = {
        actionId: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: existing ? 'update_budget' : 'create_budget',
        title: existing
          ? `Update ${normalizedCat} budget`
          : `Create ${normalizedCat} budget`,
        description: existing
          ? `Change ${normalizedCat} monthly budget from ₹${Math.round(existing.monthlyLimit).toLocaleString('en-IN')} to ₹${Math.round(parsed.monthlyLimit).toLocaleString('en-IN')}`
          : `Set ${normalizedCat} monthly budget to ₹${Math.round(parsed.monthlyLimit).toLocaleString('en-IN')}`,
        oldValues: existing
          ? { category: existing.category, monthlyLimit: roundMoney(existing.monthlyLimit), monthKey: existing.monthKey }
          : null,
        newValues: {
          category: normalizedCat,
          monthlyLimit: roundMoney(parsed.monthlyLimit),
          monthKey: activeMonth,
        },
        status: 'pending',
      };

      return {
        toolName,
        data: { requiresApproval: true, pendingAction },
        pendingAction,
      };
    }

    case 'createTransaction': {
      const schema = z.object({
        type: z.enum(['expense', 'income', 'refund']).default('expense'),
        amount: z.coerce.number().positive(),
        category: z.string().min(1),
        description: z.string().min(1),
      });
      const parsed = schema.parse(rawArgs);
      const pendingAction: PendingMutationAction = {
        actionId: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'create_transaction',
        title: `Add ${parsed.type}: ${parsed.description}`,
        description: `Record ${parsed.type} of ${roundMoney(parsed.amount)} under ${parsed.category}`,
        oldValues: null,
        newValues: {
          type: parsed.type,
          amount: roundMoney(parsed.amount),
          category: parsed.category.trim(),
          description: parsed.description.trim(),
        },
        status: 'pending',
      };
      return {
        toolName,
        data: { requiresApproval: true, pendingAction },
        pendingAction,
      };
    }

    case 'createSavingsGoal': {
      const schema = z.object({
        title: z.string().min(1),
        targetAmount: z.coerce.number().positive(),
        category: z.string().optional(),
        targetDate: z.string().optional(),
      });
      const parsed = schema.parse(rawArgs);
      const pendingAction: PendingMutationAction = {
        actionId: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'create_savings_goal',
        title: `Create savings goal "${parsed.title}"`,
        description: `Set target of ${roundMoney(parsed.targetAmount)}`,
        oldValues: null,
        newValues: {
          title: parsed.title.trim(),
          targetAmount: roundMoney(parsed.targetAmount),
          category: parsed.category?.trim() || 'General',
          targetDate: parsed.targetDate ?? null,
        },
        status: 'pending',
      };
      return {
        toolName,
        data: { requiresApproval: true, pendingAction },
        pendingAction,
      };
    }

    case 'updateFinancialProfile': {
      const fp = await prisma.financialProfile.findUnique({ where: { userId } });
      const oldValues: Record<string, unknown> = {
        monthlyIncomeEstimate: fp?.monthlyIncomeEstimate ?? 0,
        currentSavings: fp?.currentSavings ?? 0,
        monthlyDebtRepayment: fp?.monthlyDebtRepayment ?? 0,
      };
      const newValues: Record<string, unknown> = {};
      if (typeof rawArgs.monthlyIncomeEstimate === 'number') {
        newValues.monthlyIncomeEstimate = roundMoney(rawArgs.monthlyIncomeEstimate);
      }
      if (typeof rawArgs.currentSavings === 'number') {
        newValues.currentSavings = roundMoney(rawArgs.currentSavings);
      }
      if (typeof rawArgs.monthlyDebtRepayment === 'number') {
        newValues.monthlyDebtRepayment = roundMoney(rawArgs.monthlyDebtRepayment);
      }

      const pendingAction: PendingMutationAction = {
        actionId: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'update_financial_profile',
        title: 'Update financial profile',
        description: 'Update baseline financial profile figures',
        oldValues,
        newValues,
        status: 'pending',
      };
      return {
        toolName,
        data: { requiresApproval: true, pendingAction },
        pendingAction,
      };
    }

    default:
      return { toolName, data: { error: `Unknown tool: ${toolName}` } };
  }
}

export async function executeApprovedAction(
  userId: string,
  action: PendingMutationAction
): Promise<{ message: string; result: unknown }> {
  switch (action.type) {
    case 'create_budget':
    case 'update_budget': {
      const schema = z.object({
        category: z.string().min(1),
        monthlyLimit: z.coerce.number().positive(),
        monthKey: z.string().min(1),
      });
      const data = schema.parse(action.newValues);
      const saved = await prisma.budget.upsert({
        where: {
          userId_category_monthKey: {
            userId,
            category: data.category,
            monthKey: data.monthKey,
          },
        },
        update: { monthlyLimit: roundMoney(data.monthlyLimit) },
        create: {
          userId,
          category: data.category,
          monthlyLimit: roundMoney(data.monthlyLimit),
          monthKey: data.monthKey,
        },
      });
      return {
        message: `${saved.category} budget for ${saved.monthKey} saved at ${saved.monthlyLimit}.`,
        result: saved,
      };
    }

    case 'create_transaction': {
      const schema = z.object({
        type: z.enum(['expense', 'income', 'refund']),
        amount: z.coerce.number().positive(),
        category: z.string().min(1),
        description: z.string().min(1),
      });
      const data = schema.parse(action.newValues);
      const created = await prisma.transaction.create({
        data: {
          userId,
          type: data.type,
          amount: roundMoney(data.amount),
          category: data.category,
          description: data.description,
          occurredAt: new Date(),
          sourceType: 'ai',
        },
      });
      return {
        message: `Saved ${created.type} "${created.description}" for ${created.amount}.`,
        result: created,
      };
    }

    case 'create_savings_goal': {
      const schema = z.object({
        title: z.string().min(1),
        targetAmount: z.coerce.number().positive(),
        category: z.string().default('General'),
        targetDate: z.string().nullable().optional(),
      });
      const data = schema.parse(action.newValues);
      const goal = await prisma.savingsGoal.create({
        data: {
          userId,
          title: data.title,
          targetAmount: roundMoney(data.targetAmount),
          category: data.category,
          targetDate: data.targetDate ? new Date(data.targetDate) : null,
        },
      });
      return {
        message: `Created savings goal "${goal.title}" with target ${goal.targetAmount}.`,
        result: goal,
      };
    }

    case 'update_financial_profile': {
      const schema = z.object({
        monthlyIncomeEstimate: z.number().nonnegative().optional(),
        currentSavings: z.number().nonnegative().optional(),
        monthlyDebtRepayment: z.number().nonnegative().optional(),
      });
      const data = schema.parse(action.newValues);
      const updated = await prisma.financialProfile.upsert({
        where: { userId },
        update: data,
        create: { userId, ...data },
      });
      return {
        message: 'Updated your financial profile.',
        result: updated,
      };
    }

    default:
      throw new Error('Unsupported approved action type.');
  }
}
