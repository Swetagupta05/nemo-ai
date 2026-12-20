# Nemo AI — Architecture Overview

## High-Level System Design
Nemo AI is structured as a two-package workspace:
- `mobile/`: React Native (Expo SDK 58, TypeScript, Expo Router) mobile client.
- `backend/`: Node.js + Express + TypeScript REST API, deterministic financial calculation engine, PDF statement parser, and OpenRouter AI agent orchestration.

```
[Expo Mobile App]
  ├── Expo Router (Splash, Intro, Auth, Onboarding, Statement Upload, Tabs)
  ├── TanStack Query (server state & cache invalidation)
  ├── Zustand (auth session, onboarding draft, UI preferences)
  ├── Expo SecureStore (JWT persistence)
  └── Reanimated + SVG Charts + NemoCharacter
        │
        ▼ HTTPS / REST JSON + Multipart PDF
[Express Backend API]
  ├── Auth Middleware (JWT + bcryptjs + ownership guards)
  ├── Rate Limiting + Helmet + Zod Validation
  ├── Deterministic Financial Engine (summary, cashflow, budgets, insights)
  ├── Document Intelligence Pipeline (PDF text extraction + parser + dedup + HITL review)
  ├── AI Orchestrator (OpenRouter tool-calling + intent fallback + approval-gated mutations)
  └── Prisma ORM (SQLite local dev / PostgreSQL production schema)
```

## Key Engineering Decisions
1. **Deterministic Financial Truth**: All balances, category totals, budget utilization, savings progress, and insights are computed deterministically in `backend/src/services/financeEngine.ts`. The LLM never performs arithmetic or fabricates balances.
2. **Human-in-the-Loop Financial Mutations**: AI requests that mutate budgets, transactions, goals, or financial profiles generate a structured pending proposal (`old` vs `new` values) requiring explicit user confirmation before persistence.
3. **Database Portability**: Prisma schema runs locally on SQLite (`file:./dev.db`) with zero external dependencies, alongside `backend/prisma/schema.postgresql.prisma` for managed PostgreSQL (e.g., Supabase/Neon) deployment.
4. **Original Nemo Character Policy**: `NemoCharacter` renders exclusively from `mobile/assets/nemo/` (`nemo-waving.png`, `nemo-jar.png`) with Reanimated state animations and falls back to an honest missing-asset frame rather than generating or substituting a fake mascot.
