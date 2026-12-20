import { prisma } from '../lib/prisma';

export const EXPENSE_CATEGORIES = [
  'Housing',
  'Groceries',
  'Transportation',
  'Utilities',
  'Shopping',
  'Entertainment',
  'Subscriptions',
  'Healthcare',
  'Food & Dining',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getMonthKey(date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getMonthBounds(monthKey?: string): {
  monthKey: string;
  start: Date;
  end: Date;
  prevMonthKey: string;
} {
  const key = monthKey && /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : getMonthKey();
  const [yearStr, monthStr] = key.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));

  const prevDate = new Date(Date.UTC(year, monthIndex - 1, 1));
  const prevMonthKey = getMonthKey(prevDate);

  return { monthKey: key, start, end, prevMonthKey };
}

export function normalizeIncomeToMonthly(amount: number, frequency: string): number {
  switch (frequency) {
    case 'weekly':
      return roundMoney((amount * 52) / 12);
    case 'biweekly':
      return roundMoney((amount * 26) / 12);
    case 'annual':
    case 'yearly':
      return roundMoney(amount / 12);
    case 'one-time':
      return roundMoney(amount);
    case 'monthly':
    default:
      return roundMoney(amount);
  }
}

export function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface CategorySpendingItem {
  category: string;
  amount: number;
  percentage: number;
  transactionCount: number;
  source: 'recorded' | 'baseline_estimate';
}

export interface BudgetStatusItem {
  id: string;
  category: string;
  monthKey: string;
  monthlyLimit: number;
  spent: number;
  remaining: number;
  utilizationPct: number;
  alertThreshold: number;
  status: 'healthy' | 'warning' | 'exceeded';
}

export interface SavingsSummaryItem {
  id: string;
  title: string;
  category: string;
  targetAmount: number;
  currentAmount: number;
  remainingAmount: number;
  progressPct: number;
  targetDate: string | null;
  status: string;
}

export interface FinancialSummaryResult {
  monthKey: string;
  currency: string;
  dataFreshness: {
    hasRecordedIncome: boolean;
    hasRecordedExpenses: boolean;
    hasImportedStatements: boolean;
    hasOpeningBalance: boolean;
    incomeBasis: 'recorded_records' | 'onboarding_estimate' | 'missing';
    expenseBasis: 'recorded_transactions' | 'onboarding_estimate' | 'missing';
    availableBalanceBasis: 'opening_balance_plus_ledger' | 'monthly_cashflow_estimate';
  };
  totals: {
    recordedMonthlyIncome: number;
    estimatedMonthlyIncome: number;
    effectiveMonthlyIncome: number;
    recordedMonthlyExpenses: number;
    recordedMonthlyRefunds: number;
    recordedMonthlyTransfers: number;
    estimatedMonthlyExpenses: number;
    effectiveMonthlyExpenses: number;
    netMonthlyCashFlow: number;
    availableBalance: number;
    availableThisMonth: number;
    currentSavings: number;
    existingDebt: number;
    monthlyDebtRepayment: number;
    otherCommitments: number;
    totalMonthlyCommitments: number;
    recurringExpensesTotal: number;
    totalSavingsGoalTarget: number;
    totalSavingsGoalSaved: number;
  };
  categoryBreakdown: CategorySpendingItem[];
  budgets: BudgetStatusItem[];
  overallBudget: BudgetStatusItem | null;
  savingsGoals: SavingsSummaryItem[];
  recurringExpenses: Array<{
    id: string;
    description: string;
    category: string;
    amount: number;
    occurredAt: string;
  }>;
  previousMonth: {
    monthKey: string;
    recordedExpenses: number;
    recordedIncome: number;
  };
}

export async function getFinancialSummary(
  userId: string,
  monthKey?: string
): Promise<FinancialSummaryResult> {
  const { monthKey: activeMonth, start, end, prevMonthKey } = getMonthBounds(monthKey);
  const prevBounds = getMonthBounds(prevMonthKey);

  const [
    profile,
    financialProfile,
    monthIncomes,
    allIncomes,
    monthTransactions,
    prevMonthTransactions,
    allTransactions,
    budgets,
    savingsGoals,
    statementCount,
  ] = await Promise.all([
    prisma.profile.findUnique({ where: { userId } }),
    prisma.financialProfile.findUnique({ where: { userId } }),
    prisma.income.findMany({
      where: {
        userId,
        OR: [
          { receivedAt: { gte: start, lt: end } },
          { isRecurring: true },
        ],
      },
      orderBy: { receivedAt: 'desc' },
    }),
    prisma.income.findMany({ where: { userId } }),
    prisma.transaction.findMany({
      where: { userId, occurredAt: { gte: start, lt: end } },
      orderBy: { occurredAt: 'desc' },
    }),
    prisma.transaction.findMany({
      where: { userId, occurredAt: { gte: prevBounds.start, lt: prevBounds.end } },
    }),
    prisma.transaction.findMany({ where: { userId } }),
    prisma.budget.findMany({
      where: {
        userId,
        monthKey: { in: [activeMonth, 'DEFAULT'] },
      },
    }),
    prisma.savingsGoal.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.uploadedStatement.count({
      where: { userId, status: 'confirmed' },
    }),
  ]);

  const currency = profile?.currency ?? 'INR';

  // Income calculation
  const recordedIncomeFromTable = monthIncomes.reduce((acc, inc) => {
    const inPeriod = inc.receivedAt >= start && inc.receivedAt < end;
    if (inPeriod) {
      return acc + (inc.frequency === 'monthly' || inc.frequency === 'one-time'
        ? inc.amount
        : normalizeIncomeToMonthly(inc.amount, inc.frequency));
    }
    if (inc.isRecurring && inc.frequency !== 'one-time') {
      return acc + normalizeIncomeToMonthly(inc.amount, inc.frequency);
    }
    return acc;
  }, 0);

  const recordedIncomeFromTx = monthTransactions
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);

  const recordedMonthlyIncome = roundMoney(recordedIncomeFromTable + recordedIncomeFromTx);
  const estimatedMonthlyIncome = roundMoney(financialProfile?.monthlyIncomeEstimate ?? 0);
  const hasRecordedIncome = recordedMonthlyIncome > 0;
  const effectiveMonthlyIncome = hasRecordedIncome
    ? recordedMonthlyIncome
    : estimatedMonthlyIncome;

  const incomeBasis: FinancialSummaryResult['dataFreshness']['incomeBasis'] = hasRecordedIncome
    ? 'recorded_records'
    : estimatedMonthlyIncome > 0
      ? 'onboarding_estimate'
      : 'missing';

  // Expense, refund, transfer calculations
  const expenseTxs = monthTransactions.filter((t) => t.type === 'expense');
  const refundTxs = monthTransactions.filter((t) => t.type === 'refund');
  const transferTxs = monthTransactions.filter((t) => t.type === 'transfer');

  const grossExpenses = expenseTxs.reduce((acc, t) => acc + t.amount, 0);
  const recordedMonthlyRefunds = roundMoney(refundTxs.reduce((acc, t) => acc + t.amount, 0));
  const recordedMonthlyTransfers = roundMoney(transferTxs.reduce((acc, t) => acc + t.amount, 0));
  const recordedMonthlyExpenses = roundMoney(Math.max(0, grossExpenses - recordedMonthlyRefunds));

  const baselineExpensesMap = parseJsonSafe<Record<string, number>>(
    financialProfile?.baselineExpensesJson,
    {}
  );
  const estimatedMonthlyExpenses = roundMoney(
    Object.values(baselineExpensesMap).reduce(
      (sum, val) => sum + (typeof val === 'number' && Number.isFinite(val) ? Math.max(0, val) : 0),
      0
    )
  );

  const hasRecordedExpenses = expenseTxs.length > 0;
  const effectiveMonthlyExpenses = hasRecordedExpenses
    ? recordedMonthlyExpenses
    : estimatedMonthlyExpenses;

  const expenseBasis: FinancialSummaryResult['dataFreshness']['expenseBasis'] = hasRecordedExpenses
    ? 'recorded_transactions'
    : estimatedMonthlyExpenses > 0
      ? 'onboarding_estimate'
      : 'missing';

  // Category breakdown
  const categoryTotals = new Map<string, { amount: number; count: number; source: 'recorded' | 'baseline_estimate' }>();
  if (hasRecordedExpenses) {
    for (const tx of expenseTxs) {
      const prev = categoryTotals.get(tx.category) ?? { amount: 0, count: 0, source: 'recorded' as const };
      categoryTotals.set(tx.category, {
        amount: roundMoney(prev.amount + tx.amount),
        count: prev.count + 1,
        source: 'recorded',
      });
    }
    // Apply refunds against matching categories where present
    for (const ref of refundTxs) {
      const prev = categoryTotals.get(ref.category);
      if (prev) {
        categoryTotals.set(ref.category, {
          ...prev,
          amount: roundMoney(Math.max(0, prev.amount - ref.amount)),
        });
      }
    }
  } else if (estimatedMonthlyExpenses > 0) {
    for (const [category, amount] of Object.entries(baselineExpensesMap)) {
      if (typeof amount === 'number' && amount > 0) {
        categoryTotals.set(category, {
          amount: roundMoney(amount),
          count: 0,
          source: 'baseline_estimate',
        });
      }
    }
  }

  const totalForPct = Array.from(categoryTotals.values()).reduce((s, v) => s + v.amount, 0);
  const categoryBreakdown: CategorySpendingItem[] = Array.from(categoryTotals.entries())
    .map(([category, data]) => ({
      category,
      amount: roundMoney(data.amount),
      percentage: totalForPct > 0 ? roundMoney((data.amount / totalForPct) * 100) : 0,
      transactionCount: data.count,
      source: data.source,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Commitments & recurring
  const monthlyDebtRepayment = roundMoney(financialProfile?.monthlyDebtRepayment ?? 0);
  const otherCommitments = roundMoney(financialProfile?.otherCommitments ?? 0);
  const recurringTxs = expenseTxs.filter((t) => t.isRecurring || t.category === 'Subscriptions');
  const recurringExpensesTotal = roundMoney(recurringTxs.reduce((acc, t) => acc + t.amount, 0));
  const totalMonthlyCommitments = roundMoney(
    monthlyDebtRepayment + otherCommitments + recurringExpensesTotal
  );

  // Cash flow & available balance
  const netMonthlyCashFlow = roundMoney(effectiveMonthlyIncome - effectiveMonthlyExpenses);
  const availableThisMonth = roundMoney(
    effectiveMonthlyIncome - effectiveMonthlyExpenses - monthlyDebtRepayment - otherCommitments
  );

  const hasOpeningBalance =
    financialProfile?.openingBalance !== null && financialProfile?.openingBalance !== undefined;
  let availableBalance = availableThisMonth;
  let availableBalanceBasis: FinancialSummaryResult['dataFreshness']['availableBalanceBasis'] =
    'monthly_cashflow_estimate';

  if (hasOpeningBalance && financialProfile?.openingBalance !== null && financialProfile?.openingBalance !== undefined) {
    const allIncomeSum =
      allIncomes.reduce((s, i) => s + i.amount, 0) +
      allTransactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const allExpenseSum =
      allTransactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0) -
      allTransactions.filter((t) => t.type === 'refund').reduce((s, t) => s + t.amount, 0);
    availableBalance = roundMoney(financialProfile.openingBalance + allIncomeSum - allExpenseSum);
    availableBalanceBasis = 'opening_balance_plus_ledger';
  }

  // Budgets (prefer month-specific budget over DEFAULT)
  const budgetByCategory = new Map<string, typeof budgets[number]>();
  for (const b of budgets) {
    const existing = budgetByCategory.get(b.category);
    if (!existing || b.monthKey === activeMonth) {
      budgetByCategory.set(b.category, b);
    }
  }

  const budgetStatuses: BudgetStatusItem[] = [];
  let overallBudget: BudgetStatusItem | null = null;

  for (const b of budgetByCategory.values()) {
    const spent =
      b.category === 'OVERALL'
        ? effectiveMonthlyExpenses
        : roundMoney(categoryTotals.get(b.category)?.amount ?? 0);
    const remaining = roundMoney(b.monthlyLimit - spent);
    const utilizationPct =
      b.monthlyLimit > 0 ? roundMoney((spent / b.monthlyLimit) * 100) : 0;
    const status: BudgetStatusItem['status'] =
      spent > b.monthlyLimit
        ? 'exceeded'
        : utilizationPct >= b.alertThreshold
          ? 'warning'
          : 'healthy';

    const item: BudgetStatusItem = {
      id: b.id,
      category: b.category,
      monthKey: b.monthKey,
      monthlyLimit: roundMoney(b.monthlyLimit),
      spent,
      remaining,
      utilizationPct,
      alertThreshold: b.alertThreshold,
      status,
    };

    if (b.category === 'OVERALL') {
      overallBudget = item;
    } else {
      budgetStatuses.push(item);
    }
  }
  budgetStatuses.sort((a, b) => b.utilizationPct - a.utilizationPct);

  // Savings goals
  const goalSummaries: SavingsSummaryItem[] = savingsGoals.map((g) => {
    const remainingAmount = roundMoney(Math.max(0, g.targetAmount - g.currentAmount));
    const progressPct =
      g.targetAmount > 0 ? Math.min(100, roundMoney((g.currentAmount / g.targetAmount) * 100)) : 0;
    return {
      id: g.id,
      title: g.title,
      category: g.category,
      targetAmount: roundMoney(g.targetAmount),
      currentAmount: roundMoney(g.currentAmount),
      remainingAmount,
      progressPct,
      targetDate: g.targetDate ? g.targetDate.toISOString() : null,
      status: g.status,
    };
  });

  const totalSavingsGoalTarget = roundMoney(goalSummaries.reduce((s, g) => s + g.targetAmount, 0));
  const totalSavingsGoalSaved = roundMoney(goalSummaries.reduce((s, g) => s + g.currentAmount, 0));
  const currentSavings = roundMoney(
    (financialProfile?.currentSavings ?? 0) > 0
      ? (financialProfile?.currentSavings ?? 0)
      : totalSavingsGoalSaved
  );

  // Previous month comparison
  const prevExpenses = roundMoney(
    Math.max(
      0,
      prevMonthTransactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0) -
        prevMonthTransactions.filter((t) => t.type === 'refund').reduce((s, t) => s + t.amount, 0)
    )
  );
  const prevIncome = roundMoney(
    prevMonthTransactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  );

  return {
    monthKey: activeMonth,
    currency,
    dataFreshness: {
      hasRecordedIncome,
      hasRecordedExpenses,
      hasImportedStatements: statementCount > 0,
      hasOpeningBalance,
      incomeBasis,
      expenseBasis,
      availableBalanceBasis,
    },
    totals: {
      recordedMonthlyIncome,
      estimatedMonthlyIncome,
      effectiveMonthlyIncome,
      recordedMonthlyExpenses,
      recordedMonthlyRefunds,
      recordedMonthlyTransfers,
      estimatedMonthlyExpenses,
      effectiveMonthlyExpenses,
      netMonthlyCashFlow,
      availableBalance,
      availableThisMonth,
      currentSavings,
      existingDebt: roundMoney(financialProfile?.existingDebt ?? 0),
      monthlyDebtRepayment,
      otherCommitments,
      totalMonthlyCommitments,
      recurringExpensesTotal,
      totalSavingsGoalTarget,
      totalSavingsGoalSaved,
    },
    categoryBreakdown,
    budgets: budgetStatuses,
    overallBudget,
    savingsGoals: goalSummaries,
    recurringExpenses: recurringTxs.map((t) => ({
      id: t.id,
      description: t.description,
      category: t.category,
      amount: roundMoney(t.amount),
      occurredAt: t.occurredAt.toISOString(),
    })),
    previousMonth: {
      monthKey: prevMonthKey,
      recordedExpenses: prevExpenses,
      recordedIncome: prevIncome,
    },
  };
}

export interface DailyCheckInResult {
  headline: string;
  detail: string;
  deltaAmount: number | null;
  direction: 'better' | 'higher' | 'neutral';
  basis: string;
}

export interface MilestoneItem {
  id: string;
  title: string;
  subtitle: string;
  achieved: boolean;
}

export async function getDailyCheckInAndMilestones(
  userId: string,
  monthKey?: string
): Promise<{ dailyCheckIn: DailyCheckInResult; milestones: MilestoneItem[] }> {
  const now = new Date();
  const { monthKey: activeMonth, start, end, prevMonthKey } = getMonthBounds(monthKey);
  const prevBounds = getMonthBounds(prevMonthKey);
  const dayOfMonth = now.getUTCDate();
  const sameDayCutoffPrev = new Date(
    Date.UTC(
      prevBounds.start.getUTCFullYear(),
      prevBounds.start.getUTCMonth(),
      Math.min(dayOfMonth + 1, 28),
      0,
      0,
      0
    )
  );

  const [
    summary,
    currentPeriodTxs,
    prevPeriodTxs,
    totalTxCount,
    contribCount,
  ] = await Promise.all([
    getFinancialSummary(userId, activeMonth),
    prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        occurredAt: { gte: start, lt: end },
      },
    }),
    prisma.transaction.findMany({
      where: {
        userId,
        type: 'expense',
        occurredAt: { gte: prevBounds.start, lt: sameDayCutoffPrev },
      },
    }),
    prisma.transaction.count({ where: { userId } }),
    prisma.savingsContribution.count({ where: { userId } }),
  ]);

  const currSpend = roundMoney(currentPeriodTxs.reduce((s, t) => s + t.amount, 0));
  const prevSpend = roundMoney(prevPeriodTxs.reduce((s, t) => s + t.amount, 0));

  let dailyCheckIn: DailyCheckInResult;

  if (prevPeriodTxs.length > 0 && currentPeriodTxs.length > 0) {
    // Compare discretionary/top category or overall spend vs same window last month
    const diff = roundMoney(prevSpend - currSpend);
    const absDiff = Math.abs(diff);
    if (diff > 0) {
      dailyCheckIn = {
        headline: `Spending is ₹${Math.round(absDiff).toLocaleString('en-IN')} lower than last month's pace`,
        detail: `You have spent ₹${Math.round(currSpend).toLocaleString('en-IN')} so far in ${activeMonth} versus ₹${Math.round(prevSpend).toLocaleString('en-IN')} by day ${dayOfMonth} in ${prevMonthKey}.`,
        deltaAmount: diff,
        direction: 'better',
        basis: `Same-period comparison (${activeMonth} vs ${prevMonthKey})`,
      };
    } else if (diff < 0) {
      dailyCheckIn = {
        headline: `Spending is ₹${Math.round(absDiff).toLocaleString('en-IN')} ahead of last month's pace`,
        detail: `You have logged ₹${Math.round(currSpend).toLocaleString('en-IN')} in ${activeMonth} compared to ₹${Math.round(prevSpend).toLocaleString('en-IN')} by day ${dayOfMonth} in ${prevMonthKey}.`,
        deltaAmount: diff,
        direction: 'higher',
        basis: `Same-period comparison (${activeMonth} vs ${prevMonthKey})`,
      };
    } else {
      dailyCheckIn = {
        headline: 'Spending matches last month’s exact pace',
        detail: `Both ${activeMonth} and ${prevMonthKey} stand at ₹${Math.round(currSpend).toLocaleString('en-IN')} up to day ${dayOfMonth}.`,
        deltaAmount: 0,
        direction: 'neutral',
        basis: `Same-period comparison (${activeMonth} vs ${prevMonthKey})`,
      };
    }
  } else if (summary.dataFreshness.hasRecordedExpenses || summary.dataFreshness.hasRecordedIncome) {
    const top = summary.categoryBreakdown[0];
    dailyCheckIn = {
      headline:
        summary.totals.availableThisMonth >= 0
          ? `₹${Math.round(summary.totals.availableThisMonth).toLocaleString('en-IN')} monthly cash flow remaining`
          : `Expenses exceed monthly income by ₹${Math.round(Math.abs(summary.totals.availableThisMonth)).toLocaleString('en-IN')}`,
      detail: top
        ? `${top.category} leads your ${activeMonth} spending at ${top.percentage}% (₹${Math.round(top.amount).toLocaleString('en-IN')}).`
        : `Your income and budgets for ${activeMonth} are active.`,
      deltaAmount: null,
      direction: summary.totals.availableThisMonth >= 0 ? 'better' : 'higher',
      basis: `Active ledger summary (${activeMonth})`,
    };
  } else {
    dailyCheckIn = {
      headline: 'Ready for your first financial entry',
      detail: 'Add an expense, log income, or import a PDF statement to unlock daily pace comparisons.',
      deltaAmount: null,
      direction: 'neutral',
      basis: 'No recorded transactions yet',
    };
  }

  const hasBudgetOnTrack =
    summary.budgets.length > 0 && summary.budgets.every((b) => b.status !== 'exceeded');
  const completedGoal = summary.savingsGoals.find((g) => g.currentAmount >= g.targetAmount);

  const milestones: MilestoneItem[] = [
    {
      id: 'first-tx',
      title: 'First Ledger Entry',
      subtitle: 'Logged your first real transaction',
      achieved: totalTxCount > 0,
    },
    {
      id: 'first-save',
      title: 'Savings Habit Started',
      subtitle: 'Recorded savings or goal contribution',
      achieved: contribCount > 0 || summary.totals.currentSavings > 0,
    },
    {
      id: 'budget-on-track',
      title: 'Budgets Under Control',
      subtitle: 'All active category budgets within limit',
      achieved: hasBudgetOnTrack,
    },
    {
      id: 'pace-improved',
      title: 'Spending Pace Improved',
      subtitle: 'Lower spend than same period last month',
      achieved: dailyCheckIn.direction === 'better' && dailyCheckIn.deltaAmount !== null && dailyCheckIn.deltaAmount > 0,
    },
    {
      id: 'goal-hit',
      title: 'Goal Milestone Reached',
      subtitle: completedGoal ? `Completed "${completedGoal.title}"` : 'Reach 100% on a savings goal',
      achieved: Boolean(completedGoal),
    },
  ];

  return { dailyCheckIn, milestones };
}
