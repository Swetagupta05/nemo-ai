export type NemoState =
  | 'idle'
  | 'greeting'
  | 'thinking'
  | 'listening'
  | 'speaking'
  | 'happy'
  | 'concerned'
  | 'saving'
  | 'success'
  | 'celebrating'
  | 'encouraging'
  | 'confused';

export type NemoVariant = 'waving' | 'jar';

export interface UserProfile {
  id: string;
  name: string;
  ageRange?: string | null;
  employmentStatus?: string | null;
  occupation?: string | null;
  currency: string;
}

export interface FinancialProfile {
  id: string;
  userId: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  monthlyIncomeEstimate: number;
  primaryIncomeSource?: string | null;
  additionalIncomeSources: string[];
  payFrequency: 'monthly' | 'biweekly' | 'weekly' | 'annual' | 'irregular';
  nextPayDate?: string | null;
  baselineExpenses: Record<string, number>;
  currentSavings: number;
  existingDebt: number;
  monthlyDebtRepayment: number;
  otherCommitments: number;
  goals: string[];
  challenges: string[];
  openingBalance?: number | null;
}

export interface AuthUser {
  id: string;
  email: string;
  isDemo: boolean;
  profile: UserProfile | null;
  financialProfile: Partial<FinancialProfile> | null;
}

export interface IncomeItem {
  id: string;
  amount: number;
  source: string;
  frequency: string;
  receivedAt: string;
  notes?: string | null;
  isRecurring: boolean;
}

export interface TransactionItem {
  id: string;
  type: 'expense' | 'income' | 'refund' | 'transfer';
  amount: number;
  category: string;
  description: string;
  merchant?: string | null;
  occurredAt: string;
  isRecurring: boolean;
  sourceType: string;
  confidence?: number | null;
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

export interface SavingsGoalItem {
  id: string;
  title: string;
  category: string;
  targetAmount: number;
  currentAmount: number;
  remainingAmount?: number;
  progressPct?: number;
  targetDate?: string | null;
  status: string;
  contributions?: Array<{
    id: string;
    amount: number;
    contributedAt: string;
    note?: string | null;
  }>;
}

export interface FinancialInsight {
  id: string;
  title: string;
  explanation: string;
  supportingFigure: string | null;
  basis: string;
  suggestedAction: string;
  severity: 'info' | 'positive' | 'warning';
}

export interface DailyCheckIn {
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

export interface FinancialSummary {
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
  savingsGoals: SavingsGoalItem[];
  previousMonth: {
    monthKey: string;
    recordedExpenses: number;
    recordedIncome: number;
  };
}

export interface DashboardPayload {
  user: {
    id: string;
    email: string;
    isDemo: boolean;
    name: string;
    onboardingCompleted: boolean;
  };
  summary: FinancialSummary;
  dailyCheckIn?: DailyCheckIn;
  milestones?: MilestoneItem[];
  insights: FinancialInsight[];
  recentTransactions: TransactionItem[];
}

export interface PendingMutationAction {
  actionId: string;
  type: string;
  title: string;
  description: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
}

export interface StructuredMetricItem {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  nemoState?: NemoState | null;
  pendingAction?: PendingMutationAction | null;
  metrics?: StructuredMetricItem[];
  grounding?: {
    mode: string;
    model: string;
    monthKey: string;
    basis: string;
  } | null;
  suggestedFollowUps?: string[];
  createdAt: string;
}

export interface ImportedTransactionRow {
  id: string;
  occurredAt: string;
  description: string;
  amount: number;
  direction: 'debit' | 'credit';
  category: string;
  confidence: number;
  isDuplicate: boolean;
  duplicateReason?: string | null;
  status: 'pending' | 'approved' | 'rejected';
}

export interface UploadedStatementResult {
  id: string;
  fileName: string;
  fileSize: number;
  status: 'processing' | 'ready_for_review' | 'confirmed' | 'failed';
  errorMessage?: string | null;
  pageCount: number;
  extractionMethod: string;
  importedTransactions: ImportedTransactionRow[];
}
