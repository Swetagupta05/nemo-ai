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

export interface StructuredMetricItem {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}

export interface AiTurnResult {
  reply: string;
  nemoState: NemoCharacterState;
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
1. NEVER invent, guess, or estimate balances, income, expenses, budgets, or savings figures. Always call the provided financial tools to read real backend data before answering numerical questions.
2. Clearly distinguish between recorded transactions/income, onboarding estimates, and missing data. If data is missing, say so honestly and ask ONE helpful clarifying question.
3. For ANY financial mutation (creating/updating budgets, adding transactions, creating savings goals, updating financial profile), call the corresponding tool to generate a confirmation proposal. Never claim a change has been saved until the user explicitly confirms it.
4. Keep responses concise, warm, practical, and numerically grounded in the user's currency (default INR ₹).
5. Do not give regulated investment, tax, or legal advice; keep recommendations educational and practical.
6. End with practical next steps when helpful.`;

async function callOpenRouter(
  messages: OpenRouterMessage[],
  includeTools = true
): Promise<{
  content: string | null;
  toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }>;
}> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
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
    [/\bfood|dining|eating\b/i, 'Food & Dining'],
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

async function runDeterministicFallback(
  userId: string,
  userMessage: string,
  recentMessages: Array<{ role: string; content: string }>
): Promise<AiTurnResult> {
  const q = userMessage.toLowerCase();
  const toolCallsUsed: Array<{ name: string; args: Record<string, unknown> }> = [];

  await runAiTool(userId, 'getFinancialSummary', {});
  toolCallsUsed.push({ name: 'getFinancialSummary', args: {} });
  const summary = await getFinancialSummary(userId);
  const { totals, categoryBreakdown, budgets, overallBudget, savingsGoals, currency, dataFreshness } =
    summary;

  const fmt = (n: number) => formatCurrency(n, currency);
  const humanBasis = formatHumanBasis(dataFreshness.incomeBasis, dataFreshness.expenseBasis, summary.monthKey);

  // Feature A: "Can I afford to buy <item> for ₹X?"
  if (/\b(can i afford|afford to buy|afford)\b/i.test(q)) {
    const amount = parseAmountFromText(userMessage);
    if (amount === null) {
      return {
        reply: 'Tell me the price of the item you are considering, and I will check both your monthly cashflow and category budget.',
        nemoState: 'confused',
        suggestedFollowUps: [
          'Can I afford headphones for ₹4,500?',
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
        'Where am I spending most of my money?',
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

  // Feature C: Savings scenario simulator ("What if I save ₹2,000 more each month?")
  if (/\b(what if i save|save .* more|extra .* month|if i save)\b/i.test(q)) {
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
          metrics: [
            { label: 'Extra / Month', value: fmt(extra), tone: 'positive' },
            { label: '12-Month Impact', value: fmt(extra * 12), tone: 'positive' },
          ],
          suggestedFollowUps: ['Where can I reduce expenses?', 'How much money do I have left this month?'],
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

  // Check if user wants to change/set a budget (approval-gated mutation)
  if (/\b(budget|cap|limit)\b/i.test(q) && /\b(set|reduce|increase|change|update|make|create|lower)\b/i.test(q)) {
    const amount = parseAmountFromText(userMessage);
    const category = detectRequestedCategory(userMessage) ?? 'Shopping';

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

      const reply = oldLimit !== undefined
        ? `I checked your ${category} budget for ${summary.monthKey}. Currently it is ${fmt(oldLimit)} (you have spent ${fmt(spentInCat)} so far). Would you like me to update your ${category} budget from ${fmt(oldLimit)} to ${fmt(amount)}? Please review and confirm below.`
        : `You do not have a ${category} budget set for ${summary.monthKey} yet (current ${category} spending is ${fmt(spentInCat)}). Would you like me to create a ${category} budget of ${fmt(amount)}? Please confirm below.`;

      return {
        reply,
        nemoState: 'saving',
        suggestedFollowUps: ['Show my other budgets', 'Where can I cut back?'],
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

    return {
      reply: `I can help set or update your ${category} budget. What monthly amount in ${currency} would you like to set for ${category}?`,
      nemoState: 'thinking',
      suggestedFollowUps: [`Set ${category} budget to ₹3,000`, 'Show my current budgets'],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: 'Clarifying missing target budget amount',
      },
    };
  }

  // Missing data check
  if (dataFreshness.incomeBasis === 'missing' && dataFreshness.expenseBasis === 'missing') {
    return {
      reply:
        "I don't have any recorded income or expenses for you yet, so I can't calculate real totals without guessing. Would you like to complete your financial onboarding or add your monthly income first?",
      nemoState: 'concerned',
      suggestedFollowUps: ['Help me create a monthly budget', 'How do I add my income?'],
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

  // Remaining / left / afford this month
  if (/\b(left|remaining|available|afford|balance)\b/i.test(q)) {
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
        'Where am I spending most of my money?',
        'Can I afford headphones for ₹4,500?',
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

  // Subscriptions / recurring / commitments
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
      suggestedFollowUps: [
        'How can I reduce my monthly expenses?',
        'Am I spending more than I earn?',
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

  // Last month comparison
  if (/\b(last month|previous month)\b/i.test(q)) {
    const prev = summary.previousMonth;
    if (prev.recordedExpenses === 0 && prev.recordedIncome === 0) {
      return {
        reply: `You don't have any recorded transactions in ${prev.monthKey} yet, so I can't compare last month against ${summary.monthKey} (${fmt(totals.effectiveMonthlyExpenses)} spent so far). Upload a past statement or add last month's transactions if you'd like a comparison.`,
        nemoState: 'idle',
        suggestedFollowUps: ['Where am I spending most this month?', 'Show my budgets'],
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
      suggestedFollowUps: ['Where am I spending most of my money?', 'How much is left this month?'],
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

  // Spending more than earn (check before generic "spending" category breakdown)
  if (/\b(more than i earn|overspend|overspending|exceed)\b/i.test(q)) {
    const overspending = totals.effectiveMonthlyExpenses + totals.monthlyDebtRepayment > totals.effectiveMonthlyIncome;
    return {
      reply: overspending
        ? `Yes — in ${summary.monthKey}, your expenses (${fmt(totals.effectiveMonthlyExpenses)}) plus debt repayments (${fmt(totals.monthlyDebtRepayment)}) exceed your ${fmt(totals.effectiveMonthlyIncome)} monthly income by ${fmt(Math.abs(totals.availableThisMonth))}.`
        : `No — you are living within your income in ${summary.monthKey}. Out of ${fmt(totals.effectiveMonthlyIncome)} income, you have spent ${fmt(totals.effectiveMonthlyExpenses)} and have ${fmt(totals.availableThisMonth)} remaining after commitments.`,
      nemoState: overspending ? 'concerned' : 'happy',
      suggestedFollowUps: ['Where am I spending most of my money?', 'Show my monthly budgets'],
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

  // Category spending / largest expense / where money goes / follow-up on category
  const specificCat = detectRequestedCategory(userMessage);
  if (
    /\b(where|largest|biggest|most|category|categories|spending|spend|reduce|cut)\b/i.test(q) ||
    specificCat
  ) {
    await runAiTool(userId, 'getCategorySpending', {});
    toolCallsUsed.push({ name: 'getCategorySpending', args: {} });

    if (specificCat && specificCat !== 'OVERALL') {
      const cat = categoryBreakdown.find((c) => c.category === specificCat);
      const budget = budgets.find((b) => b.category === specificCat);
      if (!cat) {
        return {
          reply: `You have ₹0 recorded under ${specificCat} in ${summary.monthKey}.${budget ? ` Your ${specificCat} budget is ${fmt(budget.monthlyLimit)}.` : ''}`,
          nemoState: 'idle',
          suggestedFollowUps: ['Where am I spending most of my money?', `Set ${specificCat} budget to ₹3,000`],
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
        suggestedFollowUps: ['How do I add an expense?', 'Upload a bank statement'],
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
      reply: `Your largest expense category in ${summary.monthKey} is ${top.category} at ${fmt(top.amount)} (${top.percentage}% of your ${fmt(totals.effectiveMonthlyExpenses)} total spending). Your top 3 categories are ${top3}.`,
      nemoState: top.percentage > 45 ? 'concerned' : 'idle',
      suggestedFollowUps: [
        'How can I reduce my monthly expenses?',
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

  // Savings / paycheck / goals / major purchase
  if (/\b(save|saving|savings|goal|paycheck|purchase|plan)\b/i.test(q)) {
    await runAiTool(userId, 'getSavingsProgress', {});
    toolCallsUsed.push({ name: 'getSavingsProgress', args: {} });

    const surplus = Math.max(0, totals.availableThisMonth);
    const suggestedMonthlySave =
      surplus > 0
        ? roundMoney(Math.min(surplus, totals.effectiveMonthlyIncome * 0.2))
        : 0;

    const goalLine =
      savingsGoals.length > 0
        ? `Your active goal "${savingsGoals[0].title}" is at ${savingsGoals[0].progressPct}% (${fmt(savingsGoals[0].currentAmount)} of ${fmt(savingsGoals[0].targetAmount)}).`
        : 'You do not have a savings goal created yet.';

    const reply =
      surplus > 0
        ? `You currently have ${fmt(totals.currentSavings)} in savings, and ${fmt(surplus)} monthly surplus after expenses and commitments. Setting aside ${fmt(suggestedMonthlySave)} per paycheck/month is a realistic target without squeezing essentials. ${goalLine}`
        : `Right now your monthly expenses and commitments leave ${fmt(totals.availableThisMonth)} in surplus, so building savings starts with trimming discretionary categories first. ${goalLine}`;

    return {
      reply,
      nemoState: surplus > 0 ? 'saving' : 'concerned',
      suggestedFollowUps: [
        'Where am I spending most of my money?',
        'Reduce my Shopping budget to ₹3,000',
      ],
      toolCallsUsed,
      pendingAction: null,
      grounding: {
        mode: 'deterministic_fallback',
        model: 'nemo-deterministic-orchestrator',
        monthKey: summary.monthKey,
        basis: 'Cash flow surplus and savings goals',
      },
    };
  }

  // Follow-up context aware default summary
  const hadPrevious = recentMessages.length > 0;
  return {
    reply: `${hadPrevious ? 'Looking at your latest numbers for ' : 'Here is your snapshot for '}${summary.monthKey}: monthly income is ${fmt(totals.effectiveMonthlyIncome)}, expenses are ${fmt(totals.effectiveMonthlyExpenses)}, and remaining cash flow after commitments is ${fmt(totals.availableThisMonth)}.${overallBudget ? ` Your overall budget is ${overallBudget.utilizationPct}% used.` : ''} Ask me about any category, budget change, or savings goal!`,
    nemoState: totals.availableThisMonth >= 0 ? 'happy' : 'concerned',
    suggestedFollowUps: [
      'How much money do I have left this month?',
      'Where am I spending most of my money?',
      'Reduce my Shopping budget to ₹3,000',
    ],
    toolCallsUsed,
    pendingAction: null,
    grounding: {
      mode: 'deterministic_fallback',
      model: 'nemo-deterministic-orchestrator',
      monthKey: summary.monthKey,
      basis: 'Live financial summary',
    },
  };
}

export async function generateNemoResponse(
  userId: string,
  conversationId: string,
  userMessage: string
): Promise<AiTurnResult> {
  // Load compact controlled context: profile, goals, recent 8 messages
  const [profile, fp, recentMessages] = await Promise.all([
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

  const goals = parseJsonSafe<string[]>(fp?.goalsJson, []);
  const challenges = parseJsonSafe<string[]>(fp?.challengesJson, []);
  const contextNote = `User context: Name=${profile?.name ?? 'User'}, Currency=${profile?.currency ?? 'INR'}, Goals=${goals.join(', ') || 'none specified'}, Challenges=${challenges.join(', ') || 'none specified'}. Always call tools to get live numbers.`;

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
      suggestedFollowUps: [
        'How much money do I have left this month?',
        'Where am I spending most of my money?',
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
