# Nemo AI — LLM Integration

This document describes the implementation currently present in the repository. It is intentionally explicit about the difference between code support for OpenRouter and live provider availability in a deployed environment.

## 1. Implementation map

| File | Responsibility |
|---|---|
| `backend/src/config/env.ts` | Validates OpenRouter environment variables and exposes `isAiConfigured()` |
| `backend/src/services/aiAgent.ts` | System prompt, OpenRouter HTTP client, conversation context, tool-call loop, deterministic fallback |
| `backend/src/services/aiTools.ts` | Function/tool definitions, Zod argument validation, finance-tool execution, pending mutation proposals, approved writes |
| `backend/src/routes/ai.ts` | Authenticated chat endpoint, persistence, action confirmation/rejection |
| `backend/src/routes/conversations.ts` | User-scoped conversation and message history |

## 2. Provider request

Nemo calls the OpenRouter OpenAI-compatible Chat Completions endpoint:

```http
POST https://openrouter.ai/api/v1/chat/completions
Authorization: Bearer <OPENROUTER_API_KEY>
Content-Type: application/json
HTTP-Referer: <OPENROUTER_SITE_URL>
X-Title: <OPENROUTER_APP_NAME>
```

The model is selected using `OPENROUTER_MODEL`. The environment default in `backend/src/config/env.ts` is `google/gemini-2.0-flash-001`. The request uses temperature `0.2`, `max_tokens: 700`, and a 22-second abort timeout. Tool-enabled requests include the function definitions from `AI_TOOL_DEFINITIONS` and set `tool_choice: "auto"`. The final response request disables tools.

The following is a sanitized representation of the request body shape, not a captured production payload:

```json
{
  "model": "google/gemini-2.0-flash-001",
  "messages": [
    {
      "role": "system",
      "content": "<Nemo system instructions and compact user context>"
    },
    {
      "role": "user",
      "content": "Where am I spending the most?"
    }
  ],
  "tools": ["<registered function definitions>"],
  "tool_choice": "auto",
  "temperature": 0.2,
  "max_tokens": 700
}
```

No API key is embedded in the mobile application. Configure it as a backend-only secret in the local backend environment or hosting provider.

## 3. Prompt and context

The system prompt defines Nemo as a friendly personal-finance companion and sets important constraints:

- Do not invent financial balances, income, expenses, budgets, transactions, or profile fields.
- Use the provided financial tools for numerical financial questions.
- Use the authenticated account context for profile questions.
- Distinguish recorded transactions/income from onboarding estimates and missing data.
- For financial mutations, create a confirmation proposal and do not claim a change was saved before explicit user approval.
- Keep answers concise and grounded in the user's currency.
- Avoid regulated investment, tax, and legal advice.

For each turn, the backend loads the user's email and demo-account flag, profile, financial profile, and up to eight most recent messages from that user's conversation. The compact context string passed alongside the system instructions contains the user's name, email, currency, goals, and challenges. It does not send an unrestricted database dump to the model.

## 4. Tool calling and deterministic finance logic

The model can request registered functions. The backend parses the function arguments, dispatches the requested name through `runAiTool`, and appends the tool result as a tool message before asking the model to continue. The loop allows up to four tool-call rounds.

Read/analysis functions include:

- `getFinancialSummary`
- `getTransactions`
- `getCategorySpending`
- `calculateAvailableBalance`
- `getMonthlyBudget`
- `getSavingsProgress`
- `getRecurringExpenses`
- `analyzeAffordability`
- `simulateSavingsScenario`

These tools call backend finance/database logic. The LLM does not perform the authoritative arithmetic for financial totals; it receives tool results and explains them.

## 5. Approval-gated mutations

The model may request these write-oriented tools:

- `updateBudget`
- `createTransaction`
- `createSavingsGoal`
- `updateFinancialProfile`

These functions validate arguments and construct a `PendingMutationAction`. They do not write the requested financial change at proposal time. The pending action is persisted with the assistant message and returned to the mobile client.

The client submits an explicit decision to `POST /api/ai/actions/confirm`:

```json
{
  "messageId": "<assistant-message-id>",
  "decision": "approve"
}
```

A rejection marks the proposal as rejected and does not mutate financial data. An approval calls `executeApprovedAction`, which validates the action data again and applies the relevant Prisma write. The route checks ownership of the message before processing the decision.

## 6. Validation, privacy, and operational controls

- Chat requests are validated with Zod; message length is limited to 1,500 characters.
- The chat route requires authentication and is rate-limited to 30 requests per minute per configured limiter key.
- Conversation and pending-action records are checked against the authenticated user.
- Tool arguments are validated by tool-specific Zod schemas before execution.
- Financial queries are executed on the backend for the authenticated user.
- Provider credentials remain in backend environment variables.
- OpenRouter request failures are caught; the service logs a warning and returns the deterministic fallback rather than exposing provider error details to the user.

## 7. Fallback behavior and live status

If `OPENROUTER_API_KEY` is empty, `generateNemoResponse` does not call OpenRouter. It calls `runDeterministicFallback`, which routes supported intents and uses backend finance tools to produce grounded responses.

The deterministic fallback is also used for profile, greeting, and unsupported intents, and when a provider call fails or returns an empty response.

The repository's default model configuration is `google/gemini-2.0-flash-001`. This does **not** establish that a particular deployment currently has a valid key or that a live model request has succeeded. To verify live operation:

1. Set `OPENROUTER_API_KEY` in the backend deployment's secret environment variables.
2. Confirm `OPENROUTER_MODEL` is a model ID available to the connected OpenRouter account.
3. Restart/redeploy the backend so the environment is loaded.
4. Check the backend health endpoint's AI configuration status.
5. Send an authenticated chat request that requires a model turn and inspect the returned grounding metadata. `mode: "openrouter_tools"` indicates the OpenRouter path returned a response; `mode: "deterministic_fallback"` indicates fallback handling.
6. Review backend logs for provider errors without exposing secrets or user financial data.

Do not publish API keys, authorization headers, raw user financial records, or unredacted provider logs.

## 8. Example response metadata

A successful OpenRouter path returns grounding metadata shaped like this:

```json
{
  "mode": "openrouter_tools",
  "model": "google/gemini-2.0-flash-001",
  "monthKey": "YYYY-MM",
  "basis": "Grounded via getCategorySpending"
}
```

A deterministic fallback reports:

```json
{
  "mode": "deterministic_fallback",
  "model": "nemo-deterministic-orchestrator",
  "monthKey": "YYYY-MM",
  "basis": "<backend data source or calculation basis>"
}
```

These are illustrative shapes based on the service's response type; values vary by request and runtime configuration.
