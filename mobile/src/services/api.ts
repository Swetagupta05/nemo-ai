import { Platform } from 'react-native';
import { useAuthStore } from '@/store/authStore';
import {
  AuthUser,
  BudgetStatusItem,
  ChatMessageItem,
  DashboardPayload,
  FinancialProfile,
  IncomeItem,
  PendingMutationAction,
  SavingsGoalItem,
  TransactionItem,
  UploadedStatementResult,
  UserProfile,
} from '@/types/finance';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs?: number
): Promise<T> {
  const { apiBaseUrl, token, logout } = useAuthStore.getState();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const effectiveTimeout =
    timeoutMs ??
    (path.startsWith('/api/ai/') || path.startsWith('/api/statements/') ? 45_000 : 28_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeout);

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    const timedOut =
      err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message));
    throw new ApiError(
      timedOut
        ? `Nemo server at ${apiBaseUrl} took too long to respond (Render free tier may be waking up). Please tap retry.`
        : `Cannot reach Nemo server at ${apiBaseUrl}. Check that the backend is running.`,
      0,
      timedOut ? 'TIMEOUT_ERROR' : 'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (!response.ok) {
    if (response.status === 401 && token && !path.startsWith('/api/auth/')) {
      await logout();
    }
    const errObj = json.error as { message?: string; code?: string } | undefined;
    throw new ApiError(
      errObj?.message || `Request failed (${response.status})`,
      response.status,
      errObj?.code || 'API_ERROR'
    );
  }

  return json as T;
}

export const api = {
  health: () => request<{ status: string; aiConfigured: boolean; aiModel: string }>('/health'),

  // Auth
  register: (payload: { name: string; email: string; password: string; currency?: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  demoLogin: () =>
    request<{ token: string; user: AuthUser }>('/api/auth/demo', {
      method: 'POST',
    }),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Profile & Financial Profile
  updateProfile: (payload: Partial<UserProfile>) =>
    request<{ profile: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getFinancialProfile: () =>
    request<{ financialProfile: FinancialProfile }>('/api/financial-profile'),

  updateFinancialProfile: (payload: Partial<FinancialProfile>) =>
    request<{ financialProfile: FinancialProfile }>('/api/financial-profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Dashboard
  getDashboard: (monthKey?: string) =>
    request<DashboardPayload>(
      monthKey ? `/api/dashboard?monthKey=${encodeURIComponent(monthKey)}` : '/api/dashboard'
    ),

  // Income
  getIncomes: () => request<{ incomes: IncomeItem[] }>('/api/income'),
  createIncome: (payload: {
    amount: number;
    source: string;
    frequency: string;
    receivedAt: string;
    notes?: string;
    isRecurring?: boolean;
  }) =>
    request<{ income: IncomeItem }>('/api/income', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateIncome: (id: string, payload: Partial<IncomeItem>) =>
    request<{ income: IncomeItem }>(`/api/income/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteIncome: (id: string) =>
    request<{ ok: boolean }>(`/api/income/${id}`, { method: 'DELETE' }),

  // Transactions
  getTransactions: (params?: {
    monthKey?: string;
    category?: string;
    type?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.monthKey) qs.set('monthKey', params.monthKey);
    if (params?.category) qs.set('category', params.category);
    if (params?.type) qs.set('type', params.type);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ transactions: TransactionItem[] }>(`/api/transactions${suffix}`);
  },
  createTransaction: (payload: {
    type: 'expense' | 'income' | 'refund' | 'transfer';
    amount: number;
    category: string;
    description: string;
    merchant?: string;
    occurredAt: string;
    isRecurring?: boolean;
  }) =>
    request<{ transaction: TransactionItem }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTransaction: (id: string, payload: Partial<TransactionItem>) =>
    request<{ transaction: TransactionItem }>(`/api/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTransaction: (id: string) =>
    request<{ ok: boolean }>(`/api/transactions/${id}`, { method: 'DELETE' }),

  // Budgets
  getBudgets: (monthKey?: string) =>
    request<{
      monthKey: string;
      currency: string;
      overallBudget: BudgetStatusItem | null;
      budgets: BudgetStatusItem[];
    }>(monthKey ? `/api/budgets?monthKey=${monthKey}` : '/api/budgets'),

  upsertBudget: (payload: {
    category: string;
    monthlyLimit: number;
    monthKey?: string;
    alertThreshold?: number;
  }) =>
    request<{ budget: { id: string; category: string; monthlyLimit: number } }>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBudget: (id: string) =>
    request<{ ok: boolean }>(`/api/budgets/${id}`, { method: 'DELETE' }),

  // Savings Goals
  getSavingsGoals: () => request<{ goals: SavingsGoalItem[] }>('/api/savings-goals'),
  createSavingsGoal: (payload: {
    title: string;
    targetAmount: number;
    currentAmount?: number;
    targetDate?: string | null;
    category?: string;
  }) =>
    request<{ goal: SavingsGoalItem }>('/api/savings-goals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSavingsGoal: (id: string, payload: Partial<SavingsGoalItem>) =>
    request<{ goal: SavingsGoalItem }>(`/api/savings-goals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  contributeSavingsGoal: (id: string, payload: { amount: number; note?: string }) =>
    request<{ goal: SavingsGoalItem }>(`/api/savings-goals/${id}/contributions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteSavingsGoal: (id: string) =>
    request<{ ok: boolean }>(`/api/savings-goals/${id}`, { method: 'DELETE' }),

  // Statements
  uploadStatement: async (fileAsset: {
    uri: string;
    name: string;
    mimeType?: string;
    file?: File;
  }) => {
    const form = new FormData();
    if (Platform.OS === 'web' && fileAsset.file) {
      form.append('statement', fileAsset.file, fileAsset.name);
    } else if (Platform.OS === 'web') {
      const resp = await fetch(fileAsset.uri);
      const blob = await resp.blob();
      form.append('statement', blob, fileAsset.name);
    } else {
      form.append('statement', {
        uri: fileAsset.uri,
        name: fileAsset.name,
        type: fileAsset.mimeType || 'application/pdf',
      } as unknown as Blob);
    }
    return request<{ statement: UploadedStatementResult; warnings: string[] }>(
      '/api/statements/upload',
      {
        method: 'POST',
        body: form,
      }
    );
  },

  updateImportedItem: (
    statementId: string,
    itemId: string,
    payload: {
      description?: string;
      amount?: number;
      direction?: 'debit' | 'credit';
      category?: string;
      status?: 'pending' | 'approved' | 'rejected';
    }
  ) =>
    request<{ item: unknown }>(`/api/statements/${statementId}/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  confirmStatement: (statementId: string, approvedItemIds?: string[]) =>
    request<{ importedCount: number }>(`/api/statements/${statementId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ approvedItemIds }),
    }),

  // AI & Conversations
  sendChatMessage: (payload: { conversationId?: string; message: string }) =>
    request<{
      conversationId: string;
      userMessage: ChatMessageItem;
      assistantMessage: ChatMessageItem;
    }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmAiAction: (payload: { messageId: string; decision: 'approve' | 'reject' }) =>
    request<{
      status: 'approved' | 'rejected';
      pendingAction: PendingMutationAction;
      followUpMessage: ChatMessageItem;
    }>('/api/ai/actions/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getConversations: () =>
    request<{
      conversations: Array<{
        id: string;
        title: string;
        lastMessageAt: string;
        messageCount: number;
        preview: string;
      }>;
    }>('/api/conversations'),

  getConversation: (id: string) =>
    request<{
      conversation: {
        id: string;
        title: string;
        lastMessageAt: string;
        messages: ChatMessageItem[];
      };
    }>(`/api/conversations/${id}`),

  deleteConversation: (id: string) =>
    request<{ ok: boolean }>(`/api/conversations/${id}`, { method: 'DELETE' }),

  // Notifications
  getNotificationPrefs: () =>
    request<{
      preferences: {
        monthlyBudgetReminders: boolean;
        savingsGoalReminders: boolean;
        spendingLimitAlerts: boolean;
        monthlySummaryEnabled: boolean;
      };
    }>('/api/notifications/preferences'),

  updateNotificationPrefs: (payload: {
    monthlyBudgetReminders?: boolean;
    savingsGoalReminders?: boolean;
    spendingLimitAlerts?: boolean;
    monthlySummaryEnabled?: boolean;
  }) =>
    request<{ preferences: Record<string, boolean> }>('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
