import { env, isAiConfigured } from '../config/env';
import { prisma } from '../lib/prisma';
import { getFinancialSummary, parseJsonSafe, roundMoney } from './financeEngine';
import { formatCurrency } from './insightsEngine';
import {
  AI_TOOL_DEFINITIONS,
  PendingMutationAction,
  runAiTool,
} from './aiTools';

export type NemoCharacterState =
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

export type ChatIntent =
  | 'profile'
  | 'budget_mutation'
  | 'affordability'
  | 'savings_simulation'
  | 'transactions'
  | 'budgets'
  | 'savings'
  | 'financial_explanations'
  | 'financial_overview'
  | 'general_conversation'
  | 'unsupported';

export interface StructuredMetricItem {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}

export interface AiTurnResult {
  reply: string;
  nemoState: NemoCharacterState;
  intent: ChatIntent;
  suggestedFollowUps: string[];
  toolCallsUsed: Array<{ name: string; args: Record<string, unknown> }>;
  pendingAction: PendingMutationAction | null;
  metrics?: StructuredMetricItem[];
  grounding: {
    mode: 'openrouter_tools' | 'deterministic_fallback';
    model: string;
    monthKey: string;
    basis: string;
  };
}

interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

const SYSTEM_PROMPT = `You are Nemo, a friendly, calm, trustworthy personal finance companion inside the Nemo AI mobile app.

STRICT RULES:
1. NEVER invent, guess, or estimate balances, income, expenses, budgets, transactions, or profile fields. Always call the provided financial tools when answering numerical financial questions.
2. Answer profile/identity questions ("My name", "Give me my profile view", "What is my email address?") using ONLY the User context below—NEVER dump unsolicited financial summaries for profile or greeting questions. If a profile field is missing, tell the user honestly and point them to Settings.
3. Clearly distinguish between recorded transactions/income, onboarding estimates, and missing data. If data is missing, say so honestly and ask ONE helpful clarifying question.
4. For ANY financial mutation (creating/updating budgets, adding transactions, creating savings goals, updating financial profile), call the corresponding tool to generate a confirmation proposal. Never claim a change has been saved until the user explicitly confirms it.
5. Keep responses concise, warm, practical, and numerically grounded in the user's currency (default INR ₹).
6. Do not give regulated investment, tax, or legal advice; for unsupported out-of-scope topics, state Nemo's limitations honestly.`;

async function callOpenRouter(
  messages: OpenRouterMessage[],
  includeTools = true
): Promise<{
  content: string | null;
  toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }>;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22_000);
  let response: Response;
  try {
    response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': env.OPENROUTER_SITE_URL,
        'X-Title': env.OPENROUTER_APP_NAME,
      },
      body: JSON.stringify({
        model: env.OPENROUTER_MODEL,
        messages,
        ...(includeTools ? { tools: AI_TOOL_DEFINITIONS, tool_choice: 'auto' } : {}),
        temperature: 0.2,
        max_tokens: 700,
      }),
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenRouter request failed (${response.status}): ${errText.slice(0, 200)}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
    }>;
  };

  const msg = json.choices?.[0]?.message;
  const toolCalls = (msg?.tool_calls ?? []).map((tc) => {
    let args: Record<string, unknown> = {};
    try {
      args = tc.function?.arguments ? (JSON.parse(tc.function.arguments) as Record<string, unknown>) : {};
    } catch {
      args = {};
    }
    return {
      id: tc.id,
      name: tc.function?.name ?? '',
      args,
    };
  });

  return {
    content: msg?.content ?? null,
    toolCalls,
  };
}

function parseAmountFromText(text: string): number | null {
  const m = /(?:₹|rs\.?|inr|\$)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  if (!m) return null;
  const val = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(val) && val > 0 ? roundMoney(val) : null;
}

function detectRequestedCategory(text: string): string | null {
  const map: Array<[RegExp, string]> = [
    [/\b(overall|total|monthly)\s+budget\b/i, 'OVERALL'],
    [/\bshopping\b/i, 'Shopping'],
    [/\bgrocer(y|ies)\b/i, 'Groceries'],
    [/\bhousing|rent\b/i, 'Housing'],
    [/\bfood|dining|eating|restaurant\b/i, 'Food & Dining'],
    [/\btransport|commute|travel|fuel|uber|ola\b/i, 'Transportation'],
    [/\butilities|bills|electricity|internet\b/i, 'Utilities'],
    [/\bentertainment|movies?\b/i, 'Entertainment'],
    [/\bsubscriptions?\b/i, 'Subscriptions'],
    [/\bhealth|medical|healthcare\b/i, 'Healthcare'],
  ];
  for (const [pattern, cat] of map) {
    if (pattern.test(text)) return cat;
  }
  return null;
}

function formatHumanBasis(incomeBasis: string, expenseBasis: string, monthKey: string): string {
  const incLabel =
    incomeBasis === 'recorded_records'
      ? 'Recorded income'
      : incomeBasis === 'onboarding_estimate'
        ? 'Estimated income'
        : 'Missing income';
  const expLabel =
    expenseBasis === 'recorded_transactions'
      ? 'recorded transactions'
      : expenseBasis === 'onboarding_estimate'
        ? 'estimated expenses'
        : 'missing expenses';
  return `${incLabel} & ${expLabel} · ${monthKey}`;
}

function extractFollowUpCategoryFromHistory(
  recentMessages: Array<{ role: string; content: string }>
): string | null {
  const lastAssistant = [...recentMessages].reverse().find((m) => m.role === 'assistant');
  if (!lastAssistant) return null;
  if (/what monthly amount|what new monthly limit|would you like to set for/i.test(lastAssistant.content)) {
    return detectRequestedCategory(lastAssistant.content);
  }
  return null;
}

export function detectChatIntent(
  userMessage: string,
  recentMessages: Array<{ role: string; content: string }> = []
): ChatIntent {
  const q = userMessage.trim().toLowerCase();

  // Check short numeric follow-up to an earlier budget prompt (e.g. "₹4,500" or "Make it 5000")
  if (parseAmountFromText(userMessage) !== null && q.length <= 24) {
    const followCat = extractFollowUpCategoryFromHistory(recentMessages);
    if (followCat) return 'budget_mutation';
  }

  // 1. Out-of-scope investment / tax / legal advice explicitly handled as unsupported
  if (/\b(stock|stocks|crypto|bitcoin|mutual fund|etf|trading|tax return|itr|lawyer|legal advice|weather|capital of|recipe)\b/i.test(q)) {
    return 'unsupported';
  }

  // 2. Profile & account identity queries (must run before generic catchalls)
  if (
    /\b(my name|what'?s my name|what is my name|give me my profile|profile view|my profile|show profile|view profile|account details|my account|email address|my email|what is my email|my currency|my occupation|who am i)\b/i.test(
      q
    ) ||
    q === 'name' ||
    q === 'profile' ||
    q === 'email'
  ) {
    return 'profile';
  }

  // 3. Budget modification requests (must ask confirmation before mutating)
  if (
    /\b(budget|cap|limit)\b/i.test(q) &&
    /\b(set|reduce|increase|change|update|make|create|lower|raise|bump|adjust|edit)\b/i.test(q)
  ) {
    return 'budget_mutation';
  }

  // 4. Affordability analysis
  if (/\b(can i afford|afford to buy|could i buy|afford)\b/i.test(q)) {
    return 'affordability';
  }

  // 5. Savings scenario simulator
  if (/\b(what if i save|save .* more|extra .* month|if i save)\b/i.test(q)) {
    return 'savings_simulation';
  }

  // 6. Recent transactions / merchants / purchases
  if (
    /\b(transactions?|latest expenses?|recent expenses?|recent spending|recent activity|merchants?|purchases|what did i buy|show .* spend)\b/i.test(
      q
    )
  ) {
    return 'transactions';
  }

  // 7. Budget status / limits lookup
  if (/\b(budgets?|over budget|budget limits?|budget status|spending limits?)\b/i.test(q)) {
    return 'budgets';
  }

  // 8. Savings & goals
  if (/\b(saved|save|saving|savings|goals?|paycheck)\b/i.test(q)) {
    return 'savings';
  }

  // 9. Financial explanations (largest category, patterns, last month, subscriptions, overspending, reduce expenses)
  if (
    /\b(where .* spend|spending the most|spending most|largest|biggest|category|categories|subscription|recurring|commitment|debt|emi|bills?|last month|previous month|more than i earn|overspend|overspending|exceed|reduce my .* expenses|cut back|pattern|unusual)\b/i.test(
      q
    ) ||
    Boolean(detectRequestedCategory(userMessage))
  ) {
    return 'financial_explanations';
  }

  // 10. Financial overview (remaining money, available balance, income, expenses, summary)
  if (
    /\b(left|remaining|available|balance|cash\s*flow|income|expenses?|financial summary|summary|overview|snapshot|how much money|finances?)\b/i.test(
      q
    )
  ) {
    return 'financial_overview';
  }

  // 11. Pure conversational greeting / thanks / help
  if (
    /\b(hello|hi|hey|hiya|good morning|good afternoon|good evening|how are you|who are you|what can you do|help|thank you|thanks)\b/i.test(
      q
    )
  ) {
    return 'general_conversation';
  }

  return 'unsupported';
}

async function runDeterministicFallback(
  userId: string,
  userMessage: string,
  recentMessages: Array<{ role: string; content: string }>
): Promise<AiTurnResult> {
  const intent = detectChatIntent(userMessage, recentMessages);
  const q = userMessage.toLowerCase();
  const toolCallsUsed: Array<{ name: string; args: Record<string, unknown> }> = [];
  const monthFallback = new Date().toISOString().slice(0, 7);

  // =========================================================================
  // INTENT 1: PROFILE & ACCOUNT DETAILS (Never fetches/dumps financial summary)
  // =========================================================================
  if (intent === 'profile') {
    const userRecord = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    const prof = userRecord?.profile ?? null;
    const displayName = prof?.name?.trim() ?? '';

    const wantsEmailOnly =
      /\b(email|e-mail|mail address)\b/i.test(q) && !/\b(profile|account|details|view)\b/i.test(q);
    if (wantsEmailOnly) {
      return {
        reply: userRecord?.email
          ? `Your account email address is ${userRecord.email}.`
          : "I couldn't find an email address on your account.",
        nemoState: 'speaking',
        intent,
        suggestedFollowUps: [
          'Give me my profile view',
          'How much money do I have left this month?',
        ],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: monthFallback,
          basis: 'Authenticated user account record',
        },
      };
    }

    const wantsNameOnly =
      /\b(my name|what'?s my name|what is my name|who am i)\b/i.test(q) &&
      !/\b(profile|view|details|account)\b/i.test(q);
    if (wantsNameOnly) {
      if (!displayName) {
        return {
          reply: "I don't have your name in your profile yet. You can add it in Settings.",
          nemoState: 'confused',
          intent,
          suggestedFollowUps: ['Give me my profile view', 'What is my email address?'],
          toolCallsUsed,
          pendingAction: null,
          grounding: {
            mode: 'deterministic_fallback',
            model: 'nemo-deterministic-orchestrator',
            monthKey: monthFallback,
            basis: 'Authenticated user profile lookup',
          },
        };
      }
      return {
        reply: `Your profile name is ${displayName}${userRecord?.isDemo ? ' (Demo workspace)' : ''}.`,
        nemoState: 'happy',
        intent,
        suggestedFollowUps: ['Give me my profile view', 'How much money do I have left this month?'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: monthFallback,
          basis: 'Authenticated user profile lookup',
        },
      };
    }

    // Full profile summary ("Give me my profile view")
    const parts: string[] = [
      `Name: ${displayName || 'Not set yet (add in Settings)'}`,
      `Email: ${userRecord?.email ?? 'Unavailable'}`,
      `Currency: ${prof?.currency ?? 'INR'}`,
    ];
    if (prof?.ageRange) parts.push(`Age Range: ${prof.ageRange}`);
    if (prof?.employmentStatus) parts.push(`Employment: ${prof.employmentStatus}`);
    if (prof?.occupation) parts.push(`Occupation: ${prof.occupation}`);
    parts.push(`Account Type: ${userRecord?.isDemo ? 'Demo Sample Workspace' : 'Personal Account'}`);

    return {
      reply: `Here is your Nemo profile:\n• ${parts.join('\n• ')}\n\nYou can update your name, currency, or onboarding details anytime in Settings.`,
      nemoState: 'speaking',
      intent,
      metrics: [
        { label: 'Name', value: displayName || 'Not set', tone: displayName ? 'positive' : 'warning' },
        { label: 'Currency', value: prof?.currency ?? 'INR', tone: 'neutral' },
        { label: 'Account', value: userRecord?.isDemo ? 'Demo' : 'Personal', tone: 'neutral' },
      ],
      suggestedFollowUps: [
        'How much money do I have left this month?',
        'Show my latest transactions',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: monthFallback,
        basis: 'Authenticated user profile & account metadata',
      },
    };
  }

  // =========================================================================
  // INTENT 2: GENERAL CONVERSATION (Greetings, help, thanks — no financial dump)
  // =========================================================================
  if (intent === 'general_conversation') {
    const profile = await prisma.profile.findUnique({ where: { userId } });
    const greetingName = profile?.name?.trim() ? `, ${profile.name.trim()}` : '';

    if (/\b(thank you|thanks)\b/i.test(q)) {
      return {
        reply: `You're welcome${greetingName}! Let me know whenever you want to check your spending, budgets, or savings goals.`,
        nemoState: 'happy',
        intent,
        suggestedFollowUps: [
          'How much money do I have left this month?',
          'Show my latest transactions',
        ],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: monthFallback,
          basis: 'Conversational greeting (no financial calculation needed)',
        },
      };
    }

    return {
      reply: `Hello${greetingName}! I'm Nemo, your personal finance companion. I can check your monthly cashflow, inspect where you spend the most, show your latest transactions or budgets, track savings goals, test purchase affordability, or help adjust a budget with your approval. What would you like to look at?`,
      nemoState: 'greeting',
      intent,
      suggestedFollowUps: [
        'How much money do I have left this month?',
        'Where am I spending the most?',
        'Show my latest transactions',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: monthFallback,
        basis: 'Conversational assistant introduction',
      },
    };
  }

  // =========================================================================
  // INTENT 3: UNSUPPORTED / OUT OF SCOPE
  // =========================================================================
  if (intent === 'unsupported') {
    return {
      reply:
        "I can only help with your personal Nemo workspace—your profile details, cashflow, transactions, budgets, savings goals, and purchase affordability—and I don't provide regulated investment, tax, or legal advice or answer outside general trivia.",
      nemoState: 'confused',
      intent,
      suggestedFollowUps: [
        'Give me my profile view',
        'How much money do I have left this month?',
        'Where am I spending the most?',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: monthFallback,
        basis: 'Scope & capability boundary check',
      },
    };
  }

  // =========================================================================
  // INTENT 4: RECENT TRANSACTIONS (Uses getTransactions directly)
  // =========================================================================
  if (intent === 'transactions') {
    const profile = await prisma.profile.findUnique({ where: { userId } });
    const currency = profile?.currency ?? 'INR';
    const fmt = (n: number) => formatCurrency(n, currency);
    const txRes = await runAiTool(userId, 'getTransactions', { limit: 5 });
    toolCallsUsed.push({ name: 'getTransactions', args: { limit: 5 } });
    const txs = (txRes.data as { transactions: Array<{ description: string; category: string; amount: number; type: string; occurredAt: string }> })
      .transactions;

    if (txs.length === 0) {
      return {
        reply: "You don't have any recorded transactions yet. You can add one from the Activity tab or upload a digital PDF bank statement.",
        nemoState: 'idle',
        intent,
        suggestedFollowUps: ['Give me my profile view', 'How much have I saved?'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: monthFallback,
          basis: 'Transaction ledger query (0 records)',
        },
      };
    }

    const lines = txs.map((t) => {
      const sign = t.type === 'income' || t.type === 'refund' ? '+' : '-';
      const dateStr = new Date(t.occurredAt).toISOString().slice(0, 10);
      return `• ${dateStr}: ${t.description} (${t.category}) — ${sign}${fmt(t.amount)}`;
    });

    return {
      reply: `Here are your ${txs.length} latest recorded transaction(s):\n${lines.join('\n')}`,
      nemoState: 'speaking',
      intent,
      suggestedFollowUps: [
        'Where am I spending the most?',
        'How much money do I have left this month?',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: monthFallback,
        basis: `Latest ${txs.length} recorded transaction(s)`,
      },
    };
  }

  // Load deterministic financial summary only for financial intents below
  await runAiTool(userId, 'getFinancialSummary', {});
  toolCallsUsed.push({ name: 'getFinancialSummary', args: {} });
  const summary = await getFinancialSummary(userId);
  const { totals, categoryBreakdown, budgets, overallBudget, savingsGoals, currency, dataFreshness } =
    summary;

  const fmt = (n: number) => formatCurrency(n, currency);
  const humanBasis = formatHumanBasis(dataFreshness.incomeBasis, dataFreshness.expenseBasis, summary.monthKey);

  // =========================================================================
  // INTENT 5: BUDGET MODIFICATION REQUEST (Always requires confirmation)
  // =========================================================================
  if (intent === 'budget_mutation') {
    const amount = parseAmountFromText(userMessage);
    const category =
      detectRequestedCategory(userMessage) ??
      extractFollowUpCategoryFromHistory(recentMessages) ??
      'Shopping';

    if (amount !== null) {
      const toolOut = await runAiTool(userId, 'updateBudget', {
        category,
        monthlyLimit: amount,
        monthKey: summary.monthKey,
      });
      toolCallsUsed.push({
        name: 'updateBudget',
        args: { category, monthlyLimit: amount, monthKey: summary.monthKey },
      });
      const pending = toolOut.pendingAction ?? null;
      const oldLimit = pending?.oldValues?.monthlyLimit as number | undefined;
      const spentInCat =
        category === 'OVERALL'
          ? totals.effectiveMonthlyExpenses
          : categoryBreakdown.find((c) => c.category.toLowerCase() === category.toLowerCase())?.amount ?? 0;

      const reply =
        oldLimit !== undefined
          ? `I checked your ${category} budget for ${summary.monthKey}. Currently it is ${fmt(oldLimit)} (you have spent ${fmt(spentInCat)} so far). Would you like me to update your ${category} budget from ${fmt(oldLimit)} to ${fmt(amount)}? Please review and confirm below.`
          : `You do not have a ${category} budget set for ${summary.monthKey} yet (current ${category} spending is ${fmt(spentInCat)}). Would you like me to create a ${category} budget of ${fmt(amount)}? Please confirm below.`;

      return {
        reply,
        nemoState: 'saving',
        intent,
        suggestedFollowUps: ['Show my budgets', 'Where am I spending the most?'],
        toolCallsUsed,
        pendingAction: pending,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: `Retrieved budget & spending data for ${summary.monthKey}`,
        },
      };
    }

    await runAiTool(userId, 'getMonthlyBudget', { category });
    toolCallsUsed.push({ name: 'getMonthlyBudget', args: { category } });
    const existingBudget =
      category === 'OVERALL'
        ? overallBudget
        : budgets.find((b) => b.category.toLowerCase() === category.toLowerCase()) ?? null;
    const spentInCat =
      category === 'OVERALL'
        ? totals.effectiveMonthlyExpenses
        : categoryBreakdown.find((c) => c.category.toLowerCase() === category.toLowerCase())?.amount ?? 0;

    const currentContext = existingBudget
      ? `Currently your ${category} budget is ${fmt(existingBudget.monthlyLimit)} with ${fmt(existingBudget.spent)} spent (${existingBudget.utilizationPct}% used).`
      : `You don't have a ${category} budget set yet (${fmt(spentInCat)} spent in ${summary.monthKey}).`;

    const suggestedTarget = existingBudget
      ? Math.round(existingBudget.monthlyLimit + 1000)
      : Math.max(2000, Math.round((spentInCat || 3000) * 1.2));

    return {
      reply: `${currentContext} What new monthly limit in ${currency} would you like to set for ${category}? Once you tell me the amount, I'll prepare a confirmation card before saving any change.`,
      nemoState: 'thinking',
      intent,
      suggestedFollowUps: [
        `Set ${category} budget to ₹${suggestedTarget.toLocaleString('en-IN')}`,
        'Show my budgets',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: `Retrieved ${category} budget before proposing edit`,
      },
    };
  }

  // =========================================================================
  // INTENT 6: AFFORDABILITY CHECK
  // =========================================================================
  if (intent === 'affordability') {
    const amount = parseAmountFromText(userMessage);
    if (amount === null) {
      return {
        reply: 'Tell me the price of the item you are considering, and I will check both your monthly cashflow and category budget.',
        nemoState: 'confused',
        intent,
        suggestedFollowUps: [
          'Can I afford a ₹10,000 purchase?',
          'How much money do I have left this month?',
        ],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: `Clarifying purchase amount · ${summary.monthKey}`,
        },
      };
    }

    const cat = detectRequestedCategory(userMessage) ?? 'Shopping';
    const itemMatch = /buy\s+(?:a\s+|an\s+|some\s+)?(.+?)(?:\s+for|\s+at|\s+costing|\?|$)/i.exec(userMessage);
    const itemLabel = itemMatch?.[1]?.trim() || 'this purchase';

    const toolRes = await runAiTool(userId, 'analyzeAffordability', {
      amount,
      itemLabel,
      category: cat,
    });
    toolCallsUsed.push({ name: 'analyzeAffordability', args: { amount, itemLabel, category: cat } });

    const d = toolRes.data as {
      verdict: string;
      availableThisMonthBefore: number;
      availableThisMonthAfter: number;
      hasOpeningBalance: boolean;
      matchedBudgetCategory: string | null;
      budgetRemainingBefore: number | null;
      budgetRemainingAfter: number | null;
    };

    if (d.verdict === 'insufficient_data') {
      return {
        reply: `I can't check if ${fmt(amount)} fits yet because no monthly income or expenses are recorded. Complete onboarding or add your income first.`,
        nemoState: 'confused',
        intent,
        suggestedFollowUps: ['How much money do I have left this month?'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: `Insufficient financial records · ${summary.monthKey}`,
        },
      };
    }

    const balanceCaveat = d.hasOpeningBalance
      ? `Your recorded ledger balance is also sufficient.`
      : `Important distinction: this checks your monthly cashflow (${fmt(d.availableThisMonthBefore)} left before purchase → ${fmt(d.availableThisMonthAfter)} after), not your live bank-account balance since no opening balance is stored.`;

    const budgetLine =
      d.matchedBudgetCategory && d.budgetRemainingAfter !== null
        ? d.budgetRemainingAfter >= 0
          ? `Your ${d.matchedBudgetCategory} budget would stay within limit (${fmt(d.budgetRemainingAfter)} left).`
          : `However, it would put your ${d.matchedBudgetCategory} budget ${fmt(Math.abs(d.budgetRemainingAfter))} over limit.`
        : '';

    const verdictText =
      d.verdict === 'comfortable'
        ? `Yes, ${itemLabel} (${fmt(amount)}) fits comfortably in your ${summary.monthKey} cashflow.`
        : d.verdict === 'exceeds_budget'
          ? `Cashflow allows ${fmt(amount)}, though it exceeds your ${d.matchedBudgetCategory} budget.`
          : d.verdict === 'tight'
            ? `${itemLabel} (${fmt(amount)}) is affordable on cashflow, though it leaves a tight buffer (${fmt(d.availableThisMonthAfter)}).`
            : `No—spending ${fmt(amount)} would exceed your remaining monthly cashflow by ${fmt(Math.abs(d.availableThisMonthAfter))}.`;

    return {
      reply: `${verdictText} ${budgetLine} ${balanceCaveat}`.trim(),
      nemoState: d.verdict === 'comfortable' ? 'happy' : 'concerned',
      intent,
      metrics: [
        { label: 'Purchase', value: fmt(amount), tone: 'neutral' },
        {
          label: 'Cashflow After',
          value: fmt(d.availableThisMonthAfter),
          tone: d.availableThisMonthAfter >= 0 ? 'positive' : 'danger',
        },
        ...(d.matchedBudgetCategory && d.budgetRemainingAfter !== null
          ? [
              {
                label: `${d.matchedBudgetCategory} Budget`,
                value:
                  d.budgetRemainingAfter >= 0
                    ? `${fmt(d.budgetRemainingAfter)} left`
                    : `${fmt(Math.abs(d.budgetRemainingAfter))} over`,
                tone: (d.budgetRemainingAfter >= 0 ? 'positive' : 'warning') as 'positive' | 'warning',
              },
            ]
          : []),
      ],
      suggestedFollowUps: [
        'What if I save ₹2,000 more each month?',
        'Where am I spending the most?',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: `Affordability & cashflow check · ${humanBasis}`,
      },
    };
  }

  // =========================================================================
  // INTENT 7: SAVINGS SCENARIO SIMULATION
  // =========================================================================
  if (intent === 'savings_simulation') {
    const extra = parseAmountFromText(userMessage);
    if (extra !== null) {
      const simRes = await runAiTool(userId, 'simulateSavingsScenario', {
        extraMonthlyAmount: extra,
      });
      toolCallsUsed.push({ name: 'simulateSavingsScenario', args: { extraMonthlyAmount: extra } });
      const s = simRes.data as {
        hasGoal: boolean;
        goalTitle?: string;
        remainingNeeded?: number;
        baselineMonthlyPace?: number;
        newMonthlyPace?: number;
        monthsBefore?: number | null;
        monthsAfter?: number | null;
        monthsSaved?: number | null;
        annualExtraSaved?: number;
        availableThisMonth: number;
        feasibleFromCashflow: boolean;
      };

      if (!s.hasGoal) {
        return {
          reply: `Saving an extra ${fmt(extra)} per month adds ${fmt(s.annualExtraSaved ?? extra * 12)} over 12 months. ${s.feasibleFromCashflow ? `With ${fmt(s.availableThisMonth)} monthly surplus, this fits within your current cashflow.` : `Note: your current monthly surplus is ${fmt(s.availableThisMonth)}, so you would need to trim expenses first.`}`,
          nemoState: s.feasibleFromCashflow ? 'saving' : 'concerned',
          intent,
          metrics: [
            { label: 'Extra / Month', value: fmt(extra), tone: 'positive' },
            { label: '12-Month Impact', value: fmt(extra * 12), tone: 'positive' },
          ],
          suggestedFollowUps: ['Where am I spending the most?', 'How much money do I have left this month?'],
          toolCallsUsed,
          pendingAction: null,
          grounding: {
            mode: 'deterministic_fallback',
            model: 'nemo-deterministic-orchestrator',
            monthKey: summary.monthKey,
            basis: `Savings scenario simulation · ${humanBasis}`,
          },
        };
      }

      const timelineText =
        s.monthsBefore && s.monthsAfter
          ? `At a baseline pace of ${fmt(s.baselineMonthlyPace ?? 0)}/mo, "${s.goalTitle}" takes ~${s.monthsBefore} months. Adding ${fmt(extra)}/mo raises your pace to ${fmt(s.newMonthlyPace ?? extra)}/mo and reaches your remaining ${fmt(s.remainingNeeded ?? 0)} target in ~${s.monthsAfter} months—${s.monthsSaved} month(s) sooner!`
          : `Adding ${fmt(extra)}/mo puts "${s.goalTitle}" on track to finish its remaining ${fmt(s.remainingNeeded ?? 0)} in ~${s.monthsAfter} months.`;

      return {
        reply: `${timelineText} ${s.feasibleFromCashflow ? `Your ${fmt(s.availableThisMonth)} monthly surplus supports this pace.` : `Note: your current surplus is ${fmt(s.availableThisMonth)}, so trimming discretionary spend would help sustain this pace.`}`,
        nemoState: 'encouraging',
        intent,
        metrics: [
          { label: 'New Pace', value: `${fmt(s.newMonthlyPace ?? extra)}/mo`, tone: 'positive' },
          ...(s.monthsAfter ? [{ label: 'New Timeline', value: `${s.monthsAfter} mo`, tone: 'positive' as const }] : []),
          ...(s.monthsSaved ? [{ label: 'Time Saved', value: `${s.monthsSaved} mo`, tone: 'positive' as const }] : []),
        ],
        suggestedFollowUps: [
          'Reduce my Shopping budget to ₹3,000',
          'How much money do I have left this month?',
        ],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: `Savings timeline simulation · ${summary.monthKey}`,
        },
      };
    }
  }

  // =========================================================================
  // INTENT 8: BUDGETS STATUS
  // =========================================================================
  if (intent === 'budgets') {
    await runAiTool(userId, 'getMonthlyBudget', {});
    toolCallsUsed.push({ name: 'getMonthlyBudget', args: {} });

    if (!overallBudget && budgets.length === 0) {
      return {
        reply: `You don't have any monthly budgets set for ${summary.monthKey} yet. Ask me to create one (for example, "Set Shopping budget to ₹3,000") or configure budgets from the Budgets tab.`,
        nemoState: 'idle',
        intent,
        suggestedFollowUps: ['Set Shopping budget to ₹3,000', 'Where am I spending the most?'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: `Budget lookup for ${summary.monthKey}`,
        },
      };
    }

    const lines: string[] = [];
    if (overallBudget) {
      lines.push(
        `• Overall: ${fmt(overallBudget.spent)} / ${fmt(overallBudget.monthlyLimit)} (${overallBudget.utilizationPct}% used, ${overallBudget.remaining >= 0 ? `${fmt(overallBudget.remaining)} left` : `${fmt(Math.abs(overallBudget.remaining))} over`})`
      );
    }
    for (const b of budgets) {
      lines.push(
        `• ${b.category}: ${fmt(b.spent)} / ${fmt(b.monthlyLimit)} (${b.utilizationPct}% — ${b.status === 'exceeded' ? `${fmt(Math.abs(b.remaining))} over limit` : `${fmt(b.remaining)} left`})`
      );
    }
    const anyOver = overallBudget?.status === 'exceeded' || budgets.some((b) => b.status === 'exceeded');

    return {
      reply: `Your ${summary.monthKey} budget status:\n${lines.join('\n')}`,
      nemoState: anyOver ? 'concerned' : 'happy',
      intent,
      suggestedFollowUps: [
        'Reduce my Shopping budget to ₹3,000',
        'How much money do I have left this month?',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: `Monthly budgets & spending · ${summary.monthKey}`,
      },
    };
  }

  // =========================================================================
  // INTENT 9: SAVINGS & GOALS ("How much have I saved?")
  // =========================================================================
  if (intent === 'savings') {
    await runAiTool(userId, 'getSavingsProgress', {});
    toolCallsUsed.push({ name: 'getSavingsProgress', args: {} });

    const goalTotal = savingsGoals.reduce((sum, g) => sum + g.currentAmount, 0);
    const goalTarget = savingsGoals.reduce((sum, g) => sum + g.targetAmount, 0);
    const hasRecords = totals.currentSavings > 0 || savingsGoals.length > 0;

    if (!hasRecords && dataFreshness.incomeBasis === 'missing') {
      return {
        reply:
          "You don't have any savings or goals recorded yet. Add your savings cushion in Onboarding/Settings or create a Savings Goal on the Savings tab.",
        nemoState: 'saving',
        intent,
        suggestedFollowUps: ['Give me my profile view', 'How do I start a savings goal?'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: 'Savings profile & goals check (no records)',
        },
      };
    }

    const goalSummary =
      savingsGoals.length > 0
        ? `Across ${savingsGoals.length} savings goal(s), you have contributed ${fmt(goalTotal)} of ${fmt(goalTarget)} (${savingsGoals.map((g) => `${g.title}: ${g.progressPct}%`).join(', ')}).`
        : 'You have not created any named savings goals yet.';

    const surplus = Math.max(0, totals.availableThisMonth);
    const surplusTip =
      surplus > 0
        ? ` With ${fmt(surplus)} in monthly cashflow surplus, setting aside ${fmt(roundMoney(Math.min(surplus, totals.effectiveMonthlyIncome * 0.2)))}/mo is sustainable.`
        : '';

    return {
      reply: `Your recorded current savings cushion is ${fmt(totals.currentSavings)}. ${goalSummary}${surplusTip}`,
      nemoState: 'saving',
      intent,
      metrics: [
        { label: 'Savings Cushion', value: fmt(totals.currentSavings), tone: 'positive' },
        ...(savingsGoals.length > 0
          ? [{ label: 'In Goals', value: fmt(goalTotal), tone: 'positive' as const }]
          : []),
      ],
      suggestedFollowUps: [
        'What if I save ₹2,000 more each month?',
        'How much money do I have left this month?',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: 'Financial profile savings cushion & savings goals',
      },
    };
  }

  // Missing financial data check before financial calculations
  if (dataFreshness.incomeBasis === 'missing' && dataFreshness.expenseBasis === 'missing') {
    return {
      reply:
        "I don't have any recorded income or expenses for you yet, so I can't calculate real totals without guessing. Complete your financial onboarding or add income & transactions first.",
      nemoState: 'concerned',
      intent,
      suggestedFollowUps: ['Give me my profile view', 'How much have I saved?'],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: 'No recorded or onboarding baseline financial records found',
      },
    };
  }

  // =========================================================================
  // INTENT 10: FINANCIAL EXPLANATIONS (Top spending, last month, recurring, overspending)
  // =========================================================================
  if (intent === 'financial_explanations') {
    if (/\b(subscription|recurring|commitment|debt|emi|bills?)\b/i.test(q)) {
      await runAiTool(userId, 'getRecurringExpenses', {});
      toolCallsUsed.push({ name: 'getRecurringExpenses', args: {} });
      const itemsText =
        summary.recurringExpenses.length > 0
          ? summary.recurringExpenses
              .slice(0, 4)
              .map((r) => `${r.description} (${fmt(r.amount)})`)
              .join(', ')
          : 'no recurring expense transactions logged yet';

      return {
        reply: `Your total monthly financial commitments are ${fmt(totals.totalMonthlyCommitments)}: ${fmt(totals.recurringExpensesTotal)} in recurring bills/subscriptions (${itemsText}), ${fmt(totals.monthlyDebtRepayment)} in debt repayments, and ${fmt(totals.otherCommitments)} in other fixed commitments.`,
        nemoState: 'idle',
        intent,
        suggestedFollowUps: [
          'Where am I spending the most?',
          'How much money do I have left this month?',
        ],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: 'Recurring transactions and financial profile commitments',
        },
      };
    }

    if (/\b(last month|previous month)\b/i.test(q)) {
      const prev = summary.previousMonth;
      if (prev.recordedExpenses === 0 && prev.recordedIncome === 0) {
        return {
          reply: `You don't have any recorded transactions in ${prev.monthKey} yet, so I can't compare last month against ${summary.monthKey} (${fmt(totals.effectiveMonthlyExpenses)} spent so far).`,
          nemoState: 'idle',
          intent,
          suggestedFollowUps: ['Where am I spending the most?', 'Show my budgets'],
          toolCallsUsed,
          pendingAction: null,
          grounding: {
            mode: 'deterministic_fallback',
            model: 'nemo-deterministic-orchestrator',
            monthKey: prev.monthKey,
            basis: `Checked transactions in ${prev.monthKey}`,
          },
        };
      }
      const diff = roundMoney(totals.effectiveMonthlyExpenses - prev.recordedExpenses);
      const trend = diff > 0 ? `${fmt(diff)} higher` : `${fmt(Math.abs(diff))} lower`;
      return {
        reply: `In ${prev.monthKey}, your recorded spending was ${fmt(prev.recordedExpenses)} (income ${fmt(prev.recordedIncome)}). This month (${summary.monthKey}), your spending is ${fmt(totals.effectiveMonthlyExpenses)}, which is ${trend} than last month.`,
        nemoState: diff <= 0 ? 'happy' : 'concerned',
        intent,
        suggestedFollowUps: ['Where am I spending the most?', 'How much money do I have left this month?'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: `Compared ${summary.monthKey} vs ${prev.monthKey} transactions`,
        },
      };
    }

    if (/\b(more than i earn|overspend|overspending|exceed)\b/i.test(q)) {
      const overspending =
        totals.effectiveMonthlyExpenses + totals.monthlyDebtRepayment > totals.effectiveMonthlyIncome;
      return {
        reply: overspending
          ? `Yes — in ${summary.monthKey}, your expenses (${fmt(totals.effectiveMonthlyExpenses)}) plus debt repayments (${fmt(totals.monthlyDebtRepayment)}) exceed your ${fmt(totals.effectiveMonthlyIncome)} monthly income by ${fmt(Math.abs(totals.availableThisMonth))}.`
          : `No — you are living within your income in ${summary.monthKey}. Out of ${fmt(totals.effectiveMonthlyIncome)} income, you have spent ${fmt(totals.effectiveMonthlyExpenses)} and have ${fmt(totals.availableThisMonth)} remaining after commitments.`,
        nemoState: overspending ? 'concerned' : 'happy',
        intent,
        suggestedFollowUps: ['Where am I spending the most?', 'Show my budgets'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: 'Income vs expenses + commitments',
        },
      };
    }

    await runAiTool(userId, 'getCategorySpending', {});
    toolCallsUsed.push({ name: 'getCategorySpending', args: {} });

    const specificCat = detectRequestedCategory(userMessage);
    if (specificCat && specificCat !== 'OVERALL') {
      const cat = categoryBreakdown.find((c) => c.category === specificCat);
      const budget = budgets.find((b) => b.category === specificCat);
      if (!cat) {
        return {
          reply: `You have ₹0 recorded under ${specificCat} in ${summary.monthKey}.${budget ? ` Your ${specificCat} budget is ${fmt(budget.monthlyLimit)}.` : ''}`,
          nemoState: 'idle',
          intent,
          suggestedFollowUps: ['Where am I spending the most?', `Set ${specificCat} budget to ₹3,000`],
          toolCallsUsed,
          pendingAction: null,
          grounding: {
            mode: 'deterministic_fallback',
            model: 'nemo-deterministic-orchestrator',
            monthKey: summary.monthKey,
            basis: `Category lookup for ${specificCat}`,
          },
        };
      }

      const budgetPart = budget
        ? cat.amount > budget.monthlyLimit
          ? ` That is ${fmt(cat.amount - budget.monthlyLimit)} over your ${fmt(budget.monthlyLimit)} budget.`
          : ` You have ${fmt(budget.monthlyLimit - cat.amount)} remaining in your ${fmt(budget.monthlyLimit)} budget.`
        : '';

      return {
        reply: `Your ${cat.category} spending in ${summary.monthKey} is ${fmt(cat.amount)} (${cat.percentage}% of total spending across ${cat.transactionCount} transaction(s)).${budgetPart}`,
        nemoState: budget && cat.amount > budget.monthlyLimit ? 'concerned' : 'idle',
        intent,
        suggestedFollowUps: [
          `Reduce my ${cat.category} budget to ₹${Math.max(1000, Math.round(cat.amount * 0.85))}`,
          'How much money do I have left this month?',
        ],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: `Category breakdown (${cat.source})`,
        },
      };
    }

    if (categoryBreakdown.length === 0) {
      return {
        reply: `You don't have any expenses recorded for ${summary.monthKey} yet.`,
        nemoState: 'idle',
        intent,
        suggestedFollowUps: ['Show my latest transactions', 'How much money do I have left this month?'],
        toolCallsUsed,
        pendingAction: null,
        grounding: {
          mode: 'deterministic_fallback',
          model: 'nemo-deterministic-orchestrator',
          monthKey: summary.monthKey,
          basis: 'Empty category breakdown',
        },
      };
    }

    const top3 = categoryBreakdown
      .slice(0, 3)
      .map((c) => `${c.category}: ${fmt(c.amount)} (${c.percentage}%)`)
      .join(', ');
    const top = categoryBreakdown[0];
    return {
      reply: `Your highest spending category in ${summary.monthKey} is ${top.category} at ${fmt(top.amount)} (${top.percentage}% of your ${fmt(totals.effectiveMonthlyExpenses)} total spending). Your top 3 categories are ${top3}.`,
      nemoState: top.percentage > 45 ? 'concerned' : 'speaking',
      intent,
      metrics: categoryBreakdown.slice(0, 3).map((c) => ({
        label: c.category,
        value: fmt(c.amount),
        tone: c.category === top.category && c.percentage > 45 ? 'warning' : 'neutral',
      })),
      suggestedFollowUps: [
        'Show my budgets',
        'How much money do I have left this month?',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: `Category breakdown (${top.source})`,
      },
    };
  }

  // =========================================================================
  // INTENT 11: FINANCIAL OVERVIEW ("How much money do I have left this month?")
  // =========================================================================
  await runAiTool(userId, 'calculateAvailableBalance', {});
  toolCallsUsed.push({ name: 'calculateAvailableBalance', args: {} });

  const basisNote =
    dataFreshness.availableBalanceBasis === 'opening_balance_plus_ledger'
      ? `Based on your opening balance plus recorded transactions, your available balance is ${fmt(totals.availableBalance)}.`
      : `Note: no bank opening balance is stored, so this reflects monthly cash flow (${dataFreshness.incomeBasis === 'recorded_records' ? 'recorded income' : 'onboarding income estimate'} minus expenses and commitments).`;

  const reply =
    totals.availableThisMonth >= 0
      ? `For ${summary.monthKey}, you have ${fmt(totals.availableThisMonth)} remaining after ${fmt(totals.effectiveMonthlyExpenses)} in expenses and ${fmt(totals.monthlyDebtRepayment + totals.otherCommitments)} in debt/commitments out of ${fmt(totals.effectiveMonthlyIncome)} income. ${basisNote}`
      : `For ${summary.monthKey}, your expenses (${fmt(totals.effectiveMonthlyExpenses)}) and commitments (${fmt(totals.monthlyDebtRepayment + totals.otherCommitments)}) exceed your ${fmt(totals.effectiveMonthlyIncome)} monthly income by ${fmt(Math.abs(totals.availableThisMonth))}. ${basisNote}`;

  return {
    reply,
    nemoState: totals.availableThisMonth >= 0 ? 'happy' : 'concerned',
    intent: 'financial_overview',
    metrics: [
      { label: 'Monthly Income', value: fmt(totals.effectiveMonthlyIncome), tone: 'positive' },
      { label: 'Expenses', value: fmt(totals.effectiveMonthlyExpenses), tone: 'neutral' },
      {
        label: 'Remaining',
        value: fmt(totals.availableThisMonth),
        tone: totals.availableThisMonth >= 0 ? 'positive' : 'danger',
      },
    ],
    suggestedFollowUps: [
      'Where am I spending the most?',
      'Can I afford a ₹10,000 purchase?',
    ],
    toolCallsUsed,
    pendingAction: null,
    grounding: {
      mode: 'deterministic_fallback',
      model: 'nemo-deterministic-orchestrator',
      monthKey: summary.monthKey,
      basis: humanBasis,
    },
  };
}

export async function generateNemoResponse(
  userId: string,
  conversationId: string,
  userMessage: string
): Promise<AiTurnResult> {
  // Load compact controlled context: user, profile, goals, recent 8 messages
  const [userRecord, profile, fp, recentMessages] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, isDemo: true } }),
    prisma.profile.findUnique({ where: { userId } }),
    prisma.financialProfile.findUnique({ where: { userId } }),
    prisma.message.findMany({
      where: { conversationId, userId },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
  ]);

  const orderedRecent = recentMessages.reverse().map((m) => ({
    role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
    content: m.content,
  }));

  if (!isAiConfigured()) {
    return runDeterministicFallback(userId, userMessage, orderedRecent);
  }

  const detectedIntent = detectChatIntent(userMessage, orderedRecent);
  if (detectedIntent === 'profile' || detectedIntent === 'general_conversation' || detectedIntent === 'unsupported') {
    // Handle profile/greeting/unsupported deterministically so no LLM can hallucinate or leak unsolicited totals
    return runDeterministicFallback(userId, userMessage, orderedRecent);
  }

  const goals = parseJsonSafe<string[]>(fp?.goalsJson, []);
  const challenges = parseJsonSafe<string[]>(fp?.challengesJson, []);
  const contextNote = `User context: Name=${profile?.name || 'not set'}, Email=${userRecord?.email ?? 'unknown'}, Currency=${profile?.currency ?? 'INR'}, Goals=${goals.join(', ') || 'none specified'}, Challenges=${challenges.join(', ') || 'none specified'}. Always call tools for live financial numbers.`;

  const messages: OpenRouterMessage[] = [
    { role: 'system', content: `${SYSTEM_PROMPT}\n\n${contextNote}` },
    ...orderedRecent,
    { role: 'user', content: userMessage },
  ];

  const toolCallsUsed: Array<{ name: string; args: Record<string, unknown> }> = [];
  let pendingAction: PendingMutationAction | null = null;
  let finalReply: string | null = null;

  try {
    for (let step = 0; step < 4; step++) {
      const turn = await callOpenRouter(messages, true);
      if (turn.toolCalls.length === 0) {
        finalReply = turn.content;
        break;
      }

      messages.push({
        role: 'assistant',
        content: turn.content,
        tool_calls: turn.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        })),
      });

      for (const tc of turn.toolCalls) {
        toolCallsUsed.push({ name: tc.name, args: tc.args });
        const result = await runAiTool(userId, tc.name, tc.args);
        if (result.pendingAction) {
          pendingAction = result.pendingAction;
        }
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.name,
          content: JSON.stringify(result.data),
        });
      }
    }

    if (!finalReply) {
      const finalTurn = await callOpenRouter(messages, false);
      finalReply = finalTurn.content;
    }

    if (!finalReply || finalReply.trim().length === 0) {
      return runDeterministicFallback(userId, userMessage, orderedRecent);
    }

    const summary = await getFinancialSummary(userId);
    const nemoState: NemoCharacterState = pendingAction
      ? 'saving'
      : summary.totals.availableThisMonth < 0
        ? 'concerned'
        : 'happy';

    return {
      reply: finalReply.trim(),
      nemoState,
      intent: detectedIntent,
      suggestedFollowUps: [
        'How much money do I have left this month?',
        'Where am I spending the most?',
      ],
      toolCallsUsed,
      pendingAction,
      grounding: {
        mode: 'openrouter_tools',
        model: env.OPENROUTER_MODEL,
        monthKey: summary.monthKey,
        basis:
          toolCallsUsed.length > 0
            ? `Grounded via ${toolCallsUsed.map((t) => t.name).join(', ')}`
            : 'Grounded via user financial context',
      },
    };
  } catch (err) {
    console.warn('[OpenRouter fallback]', err instanceof Error ? err.message : 'Unknown error');
    return runDeterministicFallback(userId, userMessage, orderedRecent);
  }
}
