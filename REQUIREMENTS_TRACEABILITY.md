# Nemo AI — Requirements Traceability Matrix

| Requirement | Implementation | Verification | Status |
|---|---|---|---|
| Expo React Native TypeScript app + Expo Router | `mobile/package.json`, `mobile/src/app/` | `tsc --noEmit`, `expo-doctor` (20/20), Android & Web bundle export | Complete |
| Original Nemo character assets & `NemoCharacter` states | `mobile/src/components/NemoCharacter.tsx`, `mobile/src/constants/nemoAssets.ts`, `mobile/assets/nemo/` | Original PNGs missing from workspace; honest placeholder active without fake mascot | Partial (awaiting original PNGs) |
| Visual Design System (warm cream + mint/turquoise) | `mobile/src/theme/tokens.ts`, `mobile/src/components/ui/` | Verified in live browser render | Complete |
| Splash, Introduction & Authentication | `mobile/src/app/index.tsx`, `intro.tsx`, `auth.tsx`, `backend/src/routes/auth.ts` | Vitest auth tests + live browser navigation | Complete |
| Guided Resumable Financial Onboarding (Manual + Dictation fallback) | `mobile/src/app/onboarding.tsx`, `backend/src/routes/profile.ts` | API persistence test + `tsc` | Complete (live mic speech uses text/keyboard dictation fallback) |
| Bank Statement PDF Upload & Review Pipeline | `backend/src/services/statementParser.ts`, `backend/src/routes/statements.ts`, `mobile/src/app/statement-upload.tsx` | Vitest PDF parse, edit & confirm test | Complete (digital PDFs supported; scanned OCR unavailable) |
| Personal Financial Dashboard + Charts | `mobile/src/app/(tabs)/index.tsx`, `mobile/src/components/charts/SpendingCharts.tsx` | Live browser render + API test | Complete |
| Income, Expense, Budget & Savings CRUD | `backend/src/routes/*.ts`, `mobile/src/app/(tabs)/transactions.tsx`, `budgets.tsx`, `savings.tsx` | Vitest CRUD + ownership isolation tests | Complete |
| Deterministic Financial Calculation Engine | `backend/src/services/financeEngine.ts` | Vitest assertions on income, expenses, cashflow, budgets | Complete |
| Nemo AI Agent + Tool Calling + Approval Mutations | `backend/src/services/aiAgent.ts`, `aiTools.ts`, `backend/src/routes/ai.ts`, `mobile/src/app/(tabs)/chat.tsx` | Vitest AI Q&A + reject/approve mutation tests + live browser chat | Complete (OpenRouter ready; deterministic fallback active without API key) |
| Conversation Persistence & History | `backend/src/routes/conversations.ts`, `mobile/src/app/conversations.tsx` | Vitest list/continue/delete test | Complete |
| Personalised Financial Insights | `backend/src/services/insightsEngine.ts` | Vitest + live browser dashboard render (4 insights) | Complete |
| Notifications & Settings | `mobile/src/app/(tabs)/settings.tsx`, `backend/src/routes/notifications.ts` | Vitest preferences test + `expo-notifications` local handler | Complete (remote push requires FCM/APNs) |
| Demo Mode & Realistic Fictional Dataset | `backend/src/services/demoSeed.ts`, `backend/prisma/seed.ts` | Seeded & verified in live browser demo flow | Complete |
| Security, Privacy, Rate Limiting & Ownership Isolation | `backend/src/middleware/auth.ts`, `errorHandler.ts`, `app.ts` | Vitest 401 & cross-user 404 isolation checks | Complete |
| Android APK / EAS Build Preparation | `mobile/app.json`, `mobile/eas.json` | `expo-doctor` 20/20 + Android `.hbc` export; cloud APK build awaits EAS login | Partial (configured, APK not built without EAS auth) |
