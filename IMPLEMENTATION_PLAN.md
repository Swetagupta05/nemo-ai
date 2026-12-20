# Nemo AI — Implementation Plan

## Phases
1. **Phase 1 — Workspace & Foundation (Completed / In Progress)**: Inspect environment, verify asset availability, initialize Expo SDK 58 TypeScript app and Express TypeScript backend, establish docs.
2. **Phase 2 — Mobile Design System & Core Auth/Journey**: Theme tokens (`#FAF8F4` cream, `#2EC4B6` / `#5CE1C6` mint-turquoise, charcoal typography), reusable UI components, `NemoCharacter` state machine, Splash, Intro, Auth screens.
3. **Phase 3 — Backend Data & Deterministic Engine**: Prisma models, auth routes, profile & financial profile, income/transaction/budget/savings CRUD, deterministic financial engine, insights engine, demo seed.
4. **Phase 4 — Financial Onboarding & Statement Intelligence**: Multi-step resumable onboarding (manual + voice-fallback), PDF bank statement upload, extraction, normalization, deduplication, confidence scoring, review & approval persistence.
5. **Phase 5 — Dashboard, Financial Management & Charts**: Real-data dashboard, interactive SVG charts, full Income/Expense/Budget/Savings CRUD screens with live recalculation.
6. **Phase 6 — Nemo AI Agent & Conversation Memory**: OpenRouter gateway, server-side tool execution, approval-based mutations, conversation persistence & history management.
7. **Phase 7 — Notifications, Settings & Verification**: Notification preferences, local reminders, privacy info, Vitest/Supertest API suite, TypeScript/lint checks, EAS Android build config.
