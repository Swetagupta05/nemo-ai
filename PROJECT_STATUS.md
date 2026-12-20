# Nemo AI — Project Status

**Last Updated:** 2026-12-20

## Implemented & Verified
- **Mobile App (`mobile/`)**: Expo SDK 58 + TypeScript + Expo Router app with warm cream & mint-turquoise design system, Splash, Introduction, Auth, 6-step Resumable Financial Onboarding, PDF Bank Statement Upload & Review, Personal Financial Dashboard (with Donut & Bar charts, Budgets, Savings Goals, Personalised Insights), Activity (Income & Expense CRUD), Budgets CRUD, Savings Goals + Contributions CRUD, Nemo AI Chat (with approval-gated mutation cards), Conversation History, and Settings.
- **Backend API (`backend/`)**: Express + TypeScript + Prisma + Zod + Helmet + CORS + rate limiting + JWT authentication + user-ownership isolation, deterministic `financeEngine.ts`, `insightsEngine.ts`, `statementParser.ts`, `aiTools.ts`, `aiAgent.ts`, and demo data seeder (`demo@nemo.finance`).
- **Tests & Bundles**: 9/9 Vitest + Supertest integration tests passing; `tsc --noEmit` passing on both `backend/` and `mobile/`; `expo-doctor` 20/20 passing; Android `.hbc` and Web bundles exported cleanly; live browser verification passed across Splash, Intro, Auth, Dashboard, and Nemo AI Chat.

## Remaining External / Asset Dependencies
1. Place original `nemo-waving.png` and `nemo-jar.png` into `mobile/assets/nemo/` and run `node scripts/sync-nemo-assets.js` in `mobile/`.
2. Optional: Set `OPENROUTER_API_KEY` in `backend/.env` for live LLM tool calling (otherwise deterministic grounded fallback is active).
3. Optional: Switch `backend/prisma/schema.prisma` to `schema.postgresql.prisma` when deploying to managed PostgreSQL (Supabase/Neon).
4. Run `npx eas-cli@latest login` and `npx eas-cli@latest build -p android --profile preview` inside `mobile/` to generate the cloud Android APK.
