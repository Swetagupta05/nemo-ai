# Nemo AI

<p align="center">
  <strong>An AI-powered personal finance companion</strong><br />
  Understand your money. Build better habits. Make confident financial decisions.
</p>

<p align="center">
  <img alt="React Native" src="https://img.shields.io/badge/React_Native-0.88-20232A?logo=react&logoColor=61DAFB" />
  <img alt="Expo SDK" src="https://img.shields.io/badge/Expo-SDK_58-000020?logo=expo&logoColor=white" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-Express-339933?logo=nodedotjs&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white" />
  <img alt="Prisma" src="https://img.shields.io/badge/ORM-Prisma-2D3748?logo=prisma&logoColor=white" />
</p>

Nemo AI brings everyday money management into one focused mobile experience. It helps users understand their financial position, organize income and expenses, manage budgets and savings goals, review bank-statement transactions, and ask a friendly AI companion questions about their finances.

> **Project status:** Android preview build **V5** is available. The application and backend are actively developed; see [Current capabilities & limitations](#current-capabilities--limitations) for an accurate description of integrations that are not enabled.

---

## Contents

- [Why Nemo](#why-nemo)
- [Product capabilities](#product-capabilities)
- [Technology](#technology)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Run locally](#run-locally)
- [Environment configuration](#environment-configuration)
- [API surface](#api-surface)
- [Android preview](#android-preview)
- [Security](#security)
- [Current capabilities & limitations](#current-capabilities--limitations)
- [Roadmap](#roadmap)

## Why Nemo

Personal finance tools can feel fragmented or intimidating. Nemo is designed around a simple journey: build a financial profile, see the important numbers in one place, take practical actions, and ask questions in natural language.

The experience combines structured financial tools with an approachable mascot-led assistant, while keeping each user's financial records scoped to their own account.

## Product capabilities

| Area | What it does |
|---|---|
| Account access | Account registration, login, password-strength guidance, and session management |
| Financial onboarding | Guided profile setup for income, expenses, savings, debt, commitments, goals, and challenges |
| Home dashboard | A consolidated view of the user's financial position |
| Activity | Track and manage income and transactions |
| Budgets | Set category budgets and review spending against limits |
| Savings | Create savings goals and record contributions |
| Statement import | Upload text-based PDF statements, review extracted transactions, correct entries, and confirm imports |
| Nemo companion | Floating chat interface with finance-aware intent handling, conversation history, and approval-gated budget actions |
| Preferences | Account and notification preferences |

## Technology

**Mobile**
- React Native 0.88
- Expo SDK 58 and Expo Router
- TypeScript
- Zustand for client state
- React Query for server-state workflows
- React Native Reanimated for motion

**Backend**
- Node.js and Express
- TypeScript
- Prisma ORM
- Zod request validation
- bcryptjs password hashing
- JSON Web Tokens and server-side token revocation
- Helmet, CORS, and express-rate-limit

**Data**
- SQLite for local development
- PostgreSQL for production deployment

## Architecture

The mobile application communicates with the Express API. The API authenticates requests, applies ownership checks, and uses Prisma to read and write each user's records. Nemo's chat service combines intent routing with the user's permitted financial context.

```mermaid
flowchart TD
    U[User] --> M[Nemo AI mobile app<br/>React Native + Expo]
    M -->|HTTPS / JSON| API[Express API<br/>Node.js + TypeScript]
    API --> AUTH[Authentication<br/>JWT + password hashing]
    API --> DOMAIN[Finance and profile services]
    API --> CHAT[Nemo chat and intent routing]
    AUTH --> DB[(Prisma data layer)]
    DOMAIN --> DB
    CHAT --> DB
    DB --> SQL[(SQLite locally<br/>PostgreSQL in production)]
```

## LLM integration: OpenRouter + tool calling

Nemo's assistant is implemented in the backend in `backend/src/services/aiAgent.ts` and `backend/src/services/aiTools.ts`. The LLM is used for natural-language understanding and response composition; financial calculations and database mutations remain in deterministic backend code.

### Provider and model

- **Gateway:** [OpenRouter](https://openrouter.ai/)
- **API:** OpenAI-compatible Chat Completions endpoint (`POST https://openrouter.ai/api/v1/chat/completions`)
- **Default model ID:** `google/gemini-2.0-flash-001`
- **Configuration:** `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_SITE_URL`, and `OPENROUTER_APP_NAME` in the backend environment.
- **Request settings:** temperature `0.2`, maximum `700` output tokens, and a `22`-second request timeout. Tool calling is enabled for the agent's tool-enabled turns.

The API key is read only by the backend. It must never be placed in the mobile app or an `EXPO_PUBLIC_*` variable.

### Request and tool-calling flow

```mermaid
flowchart TD
    U[Authenticated user message] --> R[POST /api/ai/chat]
    R --> H[Load recent conversation and user context]
    H --> P[System prompt + context + messages]
    P --> L[OpenRouter Chat Completions]
    L --> D{Model requests a tool?}
    D -- No --> A[Return assistant response]
    D -- Yes --> V[Parse tool arguments]
    V --> Z[Backend tool validation and execution]
    Z --> T[Append tool result to model messages]
    T --> L
    A --> S[Persist assistant message and grounding metadata]
    S --> C[Return response to mobile app]
```

The agent loads the authenticated user's profile and financial profile, plus up to the eight most recent persisted messages in the current conversation. The system prompt instructs the model not to invent financial figures, to use tools for numerical financial questions, to distinguish recorded data from onboarding estimates, and to request explicit approval before financial changes. The profile context passed to the model includes the user's name, email, currency, goals, and challenges. Financial records are retrieved through backend tools rather than by exposing unrestricted database access to the model.

### Available tools

The model can request the following backend functions:

| Tool | Purpose |
|---|---|
| `getFinancialSummary` | Deterministic monthly income, expenses, cashflow, budgets, and savings summary |
| `getTransactions` | Retrieve the user's transactions with supported filters |
| `getCategorySpending` | Calculate spending by category |
| `calculateAvailableBalance` | Calculate available balance and remaining monthly cashflow |
| `getMonthlyBudget` | Retrieve budget limits, spending, remaining amounts, and status |
| `getSavingsProgress` | Retrieve savings goals and progress |
| `getRecurringExpenses` | Retrieve recurring expenses and commitments |
| `analyzeAffordability` | Evaluate a purchase against cashflow and budget data |
| `simulateSavingsScenario` | Simulate the effect of additional monthly savings |
| `updateBudget` | Prepare a budget create/update proposal |
| `createTransaction` | Prepare a transaction proposal |
| `createSavingsGoal` | Prepare a savings-goal proposal |
| `updateFinancialProfile` | Prepare a financial-profile update proposal |

Tool definitions are sent to OpenRouter using the Chat Completions `tools` field with `tool_choice: "auto"`. The backend parses the returned function arguments and executes only the named functions registered in `aiTools.ts`. Tool implementations validate arguments with Zod and scope database queries to the authenticated `userId`.

### Approval gate for writes

Read and analysis tools return backend-computed data. Write-oriented tools do not immediately modify financial records. They create a pending action containing the proposed change and return it to the client. The user must explicitly approve or reject it through `POST /api/ai/actions/confirm`. Only the approval path calls the corresponding database mutation. Rejecting the proposal records the rejection and leaves the financial data unchanged.

### Fallback and failure handling

When `OPENROUTER_API_KEY` is absent, Nemo routes requests to its deterministic finance-aware orchestrator. The same fallback is used for profile/greeting/out-of-scope intents and when an OpenRouter call fails or returns no usable response. The fallback uses backend financial services and database queries; it is not an LLM response.

The agent permits up to four tool-call rounds in a turn. OpenRouter request errors are caught and logged server-side before the deterministic fallback is returned. The API endpoint is authenticated and rate-limited. The model identifier and grounding mode are included in the assistant response's grounding metadata.

### Current runtime status

The codebase contains a real OpenRouter integration, but **live model usage depends on the backend deployment having a valid `OPENROUTER_API_KEY` configured**. The default model setting is a configuration default, not proof that the hosted service currently has a key or that a live request has succeeded. If the key is missing or a request fails, the app uses deterministic fallback. Confirm the deployed `/health` AI configuration status and run a real authenticated chat request before describing the hosted build as actively using the LLM.

Implementation details and a sanitized request example are documented in [docs/llm-integration.md](docs/llm-integration.md).

---

## Repository layout

```text
nemo-ai/
├── backend/
│   ├── prisma/              # Prisma schemas and seed data
│   ├── src/
│   │   ├── config/          # Environment configuration
│   │   ├── lib/             # Shared infrastructure
│   │   ├── middleware/      # Authentication and error handling
│   │   ├── routes/          # HTTP API routes
│   │   ├── services/        # Finance, statements, and AI logic
│   │   └── utils/           # Validation and ownership helpers
│   ├── tests/
│   ├── .env.example
│   └── package.json
├── mobile/
│   ├── app/                 # Expo Router screens and layouts
│   ├── src/                 # Mobile components, state, and utilities
│   ├── assets/
│   ├── .env.example
│   ├── app.json
│   ├── eas.json
│   └── package.json
└── render.yaml              # Render backend deployment configuration
```

## Run locally

### Prerequisites

- Node.js (LTS recommended) and npm
- Git
- Android Studio / Android device, or Expo Go for local development
- PostgreSQL only if you choose PostgreSQL locally; the default development schema uses SQLite

### 1. Clone the repository

```bash
git clone https://github.com/Swetagupta05/nemo-ai.git
cd nemo-ai
```

### 2. Configure and start the backend

```bash
cd backend
npm ci
```

Create a local environment file from the example:

**macOS / Linux**
```bash
cp .env.example .env
```

**Windows PowerShell**
```powershell
Copy-Item .env.example .env
```

The default `DATABASE_URL` in the example uses a local SQLite database. Set a unique, strong local `JWT_SECRET` before running the application.

Generate the Prisma client and initialize the local database:

```bash
npm run prisma:generate
npm run prisma:migrate
```

Start the API in development mode:

```bash
npm run dev
```

The backend defaults to `http://localhost:4000`. Check its health endpoint:

```text
GET http://localhost:4000/health
```

### 3. Configure and start the mobile app

In a second terminal:

```bash
cd mobile
npm ci
```

Create `.env` from `.env.example` and set `EXPO_PUBLIC_API_URL` to an address reachable from the device.

Examples:
- Android emulator: `http://10.0.2.2:4000`
- iOS simulator: `http://localhost:4000`
- Physical phone: `http://YOUR_COMPUTER_LAN_IP:4000` (phone and computer must be on the same network)

Start Expo:

```bash
npx expo start
```

Use the Expo CLI instructions to open the app on an emulator or compatible development device.

> **Note:** A physical device cannot usually reach your computer through `localhost`. Use your computer's LAN IP address for local device testing.

## Environment configuration

Never commit real `.env` files or credentials. The repository includes example files with the supported variable names.

### Backend — `backend/.env`

| Variable | Purpose |
|---|---|
| `PORT` | API server port (example: `4000`) |
| `NODE_ENV` | Runtime environment |
| `DATABASE_URL` | SQLite or PostgreSQL connection string |
| `JWT_SECRET` | Secret used to sign authentication tokens; replace the example value |
| `JWT_EXPIRES_IN` | Token lifetime |
| `OPENROUTER_API_KEY` | Optional key for enabling the OpenRouter model integration |
| `OPENROUTER_MODEL` | OpenRouter model identifier |
| `OPENROUTER_SITE_URL` | Optional application origin metadata |
| `OPENROUTER_APP_NAME` | Application name sent as provider metadata |
| `CORS_ORIGIN` | Allowed origin or comma-separated origins; `*` is configured in the example |

### Mobile — `mobile/.env`

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_API_URL` | Base URL of the backend API |

Only public, non-secret configuration belongs in `EXPO_PUBLIC_*` variables because those values are bundled into the client application.

### PostgreSQL / Render

The production deployment uses the PostgreSQL Prisma schema at `backend/prisma/schema.postgresql.prisma`. The root `render.yaml` describes the Render web service, build command, health-check path, and required environment variables. Configure the database URL and any provider credentials in the hosting dashboard; do not place production secrets in source control.

## API surface

The backend exposes a health endpoint and feature-based API groups. Protected operations require a valid authenticated session.

| Base path | Responsibility |
|---|---|
| `/health` | Service health and AI configuration status |
| `/api/auth` | Registration, login, current session, and logout |
| `/api/profile` | Basic user profile |
| `/api/financial-profile` | Financial onboarding information |
| `/api/dashboard` | Dashboard summary |
| `/api/income` | Income records |
| `/api/transactions` | Transaction records |
| `/api/budgets` | Budget management |
| `/api/savings-goals` | Savings goals and contributions |
| `/api/statements` | PDF statement upload, review, and confirmation |
| `/api/ai` | Nemo chat and approval decisions for supported actions |
| `/api/conversations` | Conversation history and management |
| `/api/notifications` | Notification preferences |

For exact request schemas and route behavior, refer to the corresponding files under `backend/src/routes/`.

## Android preview

**Nemo AI V5 — Android APK**

[Download the V5 APK](https://expo.dev/artifacts/eas/y86IpQmo9DASwUiv39p0UoWNd1hmcX7zlRJN7rNaekE)

- Application ID: `com.nemoai.finance`
- Android version code: `5`
- Build profile: EAS `preview`
- Configured API: `https://nemo-ai-z7f7.onrender.com`

[View the EAS build](https://expo.dev/accounts/sweta05/projects/nemo-ai/builds/9ae824a8-857f-4b62-a2bf-4a210b88aec1)

## Security

Security controls implemented in the application include:

- Passwords are hashed with bcryptjs; plaintext passwords are not stored.
- Password policy is validated by both mobile and backend code.
- JWT authentication protects private API routes.
- Logout revokes the active token server-side.
- Resource ownership checks prevent users from reading or modifying another user's protected financial records.
- Request validation is applied to supported API inputs.
- Authentication and AI endpoints use rate limiting.
- Helmet and configured CORS middleware are applied by the API.

Do not share production credentials, tokens, database URLs, or private user financial data.

## Current capabilities & limitations

Nemo is a working project, but not every planned integration is enabled in the current preview:

- **AI provider:** The application has deterministic, finance-aware intent handling. A live OpenRouter LLM is not enabled unless a valid `OPENROUTER_API_KEY` is configured in the backend environment.
- **Statement extraction:** The current parser handles text-based PDF statements. Scanned-image PDF OCR is not included.
- **Password recovery:** A production email-based password reset flow requires an email provider and reset-token delivery/verification integration; do not assume it is available until configured and tested.
- **Notifications:** The current implementation includes notification preferences and local reminder behavior; remote push delivery requires additional provider configuration and device setup.
- **Voice input:** Voice input depends on platform/browser capabilities; native offline speech recognition is not bundled as a standalone engine.

These limitations are stated to make the current build's capabilities clear and testable.

## Roadmap

Potential next steps for the project:

- Enable and evaluate a production LLM provider for Nemo chat.
- Add secure email-based password recovery.
- Expand statement support with OCR for scanned documents.
- Add end-to-end device testing and remote push delivery.
- Improve accessibility, localization, and automated mobile UI coverage.

---

<p align="center">
  <strong>Nemo AI</strong><br />
  Personal finance, made more understandable.
</p>
