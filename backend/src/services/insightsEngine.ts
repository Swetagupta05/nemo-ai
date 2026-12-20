import { FinancialSummaryResult, roundMoney } from './financeEngine';

export interface FinancialInsight {
  id: string;
  title: string;
  explanation: string;
  supportingFigure: string | null;
  basis: string;
  suggestedAction: string;
  severity: 'info' | 'positive' | 'warning';
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;
  return `${symbol}${Math.round(amount).toLocaleString('en-IN')}`;
}

export function generateInsights(summary: FinancialSummaryResult): FinancialInsight[] {
  const insights: FinancialInsight[] = [];
  const { totals, categoryBreakdown, budgets, overallBudget, recurringExpenses, savingsGoals, currency } =
    summary;

  // Do not invent insights when there is no underlying income or expense data
  if (
    summary.dataFreshness.incomeBasis === 'missing' &&
    summary.dataFreshness.expenseBasis === 'missing'
  ) {
    return [];
  }

  // 1. Largest expense category
  if (categoryBreakdown.length > 0) {
    const top = categoryBreakdown[0];
    insights.push({
      id: 'largest-expense',
      title: `Largest expense: ${top.category}`,
      explanation: `${top.category} accounts for ${top.percentage}% of your monthly spending.`,
      supportingFigure: formatCurrency(top.amount, currency),
      basis:
        top.source === 'recorded'
          ? `Calculated from ${top.transactionCount} recorded transaction(s) in ${summary.monthKey}.`
          : 'Based on your onboarding monthly expense estimate.',
      suggestedAction:
        top.percentage >= 35
          ? `Review ${top.category} line items or set a target cap if discretionary.`
          : `Keep tracking ${top.category} expenses to stay on plan.`,
      severity: top.percentage >= 45 ? 'warning' : 'info',
    });
  }

  // 2. Budget warnings / exceedances
  const exceeded = budgets.filter((b) => b.status === 'exceeded');
  const warning = budgets.filter((b) => b.status === 'warning');
  if (exceeded.length > 0) {
    const worst = exceeded[0];
    const overBy = roundMoney(worst.spent - worst.monthlyLimit);
    insights.push({
      id: `budget-exceeded-${worst.category}`,
      title: `${worst.category} budget exceeded`,
      explanation: `You have spent ${formatCurrency(worst.spent, currency)} against a ${formatCurrency(worst.monthlyLimit, currency)} limit (${worst.utilizationPct}%).`,
      supportingFigure: `+${formatCurrency(overBy, currency)} over`,
      basis: `Budget comparison for ${summary.monthKey}.`,
      suggestedAction: `Pause non-essential ${worst.category} spending or ask Nemo to adjust this budget.`,
      severity: 'warning',
    });
  } else if (warning.length > 0) {
    const near = warning[0];
    insights.push({
      id: `budget-warning-${near.category}`,
      title: `${near.category} budget at ${near.utilizationPct}%`,
      explanation: `You have ${formatCurrency(near.remaining, currency)} left in your ${near.category} budget this month.`,
      supportingFigure: `${formatCurrency(near.remaining, currency)} left`,
      basis: `Budget threshold (${near.alertThreshold}%) reached in ${summary.monthKey}.`,
      suggestedAction: `Pace remaining ${near.category} purchases through month-end.`,
      severity: 'warning',
    });
  } else if (overallBudget && overallBudget.status === 'healthy') {
    insights.push({
      id: 'overall-budget-healthy',
      title: 'Overall monthly budget is on track',
      explanation: `You have used ${overallBudget.utilizationPct}% of your ${formatCurrency(overallBudget.monthlyLimit, currency)} monthly budget.`,
      supportingFigure: `${formatCurrency(overallBudget.remaining, currency)} remaining`,
      basis: `Overall budget tracking for ${summary.monthKey}.`,
      suggestedAction: 'Consider moving surplus funds toward a savings goal at month-end.',
      severity: 'positive',
    });
  }

  // 3. Cash flow / remaining money
  if (totals.effectiveMonthlyIncome > 0) {
    if (totals.availableThisMonth >= 0) {
      const savingsRate = roundMoney(
        (totals.availableThisMonth / totals.effectiveMonthlyIncome) * 100
      );
      insights.push({
        id: 'positive-cashflow',
        title: 'Positive monthly surplus available',
        explanation: `After recorded expenses and debt commitments, you have ${formatCurrency(totals.availableThisMonth, currency)} remaining (${savingsRate}% of income).`,
        supportingFigure: formatCurrency(totals.availableThisMonth, currency),
        basis:
          summary.dataFreshness.incomeBasis === 'recorded_records'
            ? 'Calculated from recorded income, expenses, and commitments.'
            : 'Estimated from onboarding income and recorded/estimated expenses.',
        suggestedAction:
          savingsGoals.length > 0
            ? `Allocate part of your surplus toward "${savingsGoals[0].title}".`
            : 'Create a savings goal to put this surplus to work.',
        severity: 'positive',
      });
    } else {
      insights.push({
        id: 'negative-cashflow',
        title: 'Expenses exceed monthly income',
        explanation: `Your recorded expenses and commitments exceed your monthly income by ${formatCurrency(Math.abs(totals.availableThisMonth), currency)}.`,
        supportingFigure: `-${formatCurrency(Math.abs(totals.availableThisMonth), currency)}`,
        basis: `Cash flow calculation for ${summary.monthKey}.`,
        suggestedAction: 'Review top discretionary categories or confirm all monthly income is logged.',
        severity: 'warning',
      });
    }
  }

  // 4. Recurring subscriptions
  if (recurringExpenses.length >= 2 && totals.recurringExpensesTotal > 0) {
    insights.push({
      id: 'recurring-commitments',
      title: `${recurringExpenses.length} recurring expenses detected`,
      explanation: `Recurring bills and subscriptions total ${formatCurrency(totals.recurringExpensesTotal, currency)} this month.`,
      supportingFigure: formatCurrency(totals.recurringExpensesTotal, currency),
      basis: 'Sum of transactions flagged as recurring or categorized under Subscriptions.',
      suggestedAction: 'Audit subscriptions you rarely use to unlock easy monthly savings.',
      severity: 'info',
    });
  }

  return insights.slice(0, 4);
}
