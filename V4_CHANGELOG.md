# Nemo AI — V4 Changelog

**Date:** 2026-12-21  
**Target Android Version:** `com.nemoai.finance` `versionCode: 4`

## 1. Root Causes Discovered
1. **Unrelated Chatbot Financial Summary Leakage:** `backend/src/services/aiAgent.ts` (`runDeterministicFallback`) unconditionally ran `getFinancialSummary` at the top of every message and ended with a catch-all financial snapshot. Profile queries (`"My name"`, `"Give me my profile view"`, `"What is my email address?"`), greetings (`"Hello"`), transaction requests (`"Show my latest transactions"`), and out-of-scope questions fell through to the same income/expense summary.
2. **Weak Password Policy & Lack of Server Token Revocation:** Registration allowed 6-character weak passwords (`min(6)`), had no strength meter or confirm-password check, and `POST /api/auth/logout` returned `200 OK` without invalidating the active JWT server-side. Unknown-email vs wrong-password logins skipped bcrypt work asymmetrically.
3. **Authorization Error Consistency:** Several route handlers filtered `findFirst({ where: { id, userId } })` and threw `404 NOT_FOUND` instead of explicitly returning `403 FORBIDDEN` when a resource existed for another user.
4. **Permanent Chat Bottom Tab:** `Nemo AI` occupied one of 6 cramped bottom tabs (`(tabs)/chat.tsx`) instead of a clean 5-tab layout with a persistent Floating Nemo Chat button + slide-up sheet.

## 2. Chatbot Intelligence Changes
- Added explicit 11-branch `detectChatIntent` routing (`profile`, `budget_mutation`, `affordability`, `savings_simulation`, `transactions`, `budgets`, `savings`, `financial_explanations`, `financial_overview`, `general_conversation`, `unsupported`) in [aiAgent.ts](file:///c:/Users/Admin/Documents/nemo-ai/backend/src/services/aiAgent.ts).
- **Minimal Data Fetching by Intent:**
  - `profile` queries only `User` + `Profile` and returns only profile/email metadata (never financial figures); if `profile.name` is empty, responds `"I don't have your name in your profile yet. You can add it in Settings."`.
  - `general_conversation` greets warmly without financial dumps.
  - `transactions` queries `getTransactions` directly.
  - `budgets`, `savings`, `affordability`, `savings_simulation`, `financial_explanations`, and `financial_overview` fetch deterministic financial ledger summaries only when needed.
  - `budget_mutation` without an explicit amount retrieves current category budget status and asks for the new target amount before proposing an approval card.
  - `unsupported` clearly states Nemo's scope boundaries without hallucinating.
- Exposed `intent` on `/api/ai/chat` assistant responses (`backend/src/routes/ai.ts`) and hardened OpenRouter system prompt when `OPENROUTER_API_KEY` is configured so `profile`, `general_conversation`, and `unsupported` never leak financial totals.

## 3. Password Policy & Authentication Changes
- Added shared policy evaluator (`backend/src/utils/passwordPolicy.ts` & `mobile/src/utils/passwordPolicy.ts`):
  - Enforces **minimum 12 characters**, rejects common passphrases, repeated runs (`aaaaa`), 5+ sequential runs (`12345`, `abcde`), all-digit strings, and passwords containing the user's email local-part or name.
  - Scores live passphrase strength as `Weak`, `Fair`, `Good`, or `Strong` with actionable guidance (`"Use at least 12 characters. A longer, unique passphrase is harder to guess."`).
- **Signup UI ([auth.tsx](file:///c:/Users/Admin/Documents/nemo-ai/mobile/src/app/auth.tsx)):** Added live 4-segment strength meter, guidance copy, show/hide toggle, Confirm Passphrase field with mismatch validation, duplicate-submission guards, normalized lowercase email handling, and an explicit `"Account Created Successfully"` card allowing direct login or onboarding continuation.
- **Anti-Enumeration Login & Revocation ([auth.ts](file:///c:/Users/Admin/Documents/nemo-ai/backend/src/routes/auth.ts), [middleware/auth.ts](file:///c:/Users/Admin/Documents/nemo-ai/backend/src/middleware/auth.ts)):**
  - Normalized both unknown-email and bad-password failures to run bcrypt comparison (`DUMMY_BCRYPT_HASH`) and return the identical message: `"We couldn't sign you in. Check your email and password, or create an account if you're new to Nemo."` alongside `"Try again"` and `"Create an account"` actions.
  - Honest notice that email password reset is unavailable without an email provider.
  - Added `RevokedToken` table in both Prisma schemas (`schema.prisma` & `schema.postgresql.prisma`) + `revokeToken()` in `POST /api/auth/logout` so logged-out JWTs immediately return `401 SESSION_REVOKED`.

## 4. Authorization Changes
- Added [ownership.ts](file:///c:/Users/Admin/Documents/nemo-ai/backend/src/utils/ownership.ts) (`assertResourceOwner`) and updated `transactions.ts`, `income.ts`, `budgets.ts`, `savings.ts`, `conversations.ts`, `statements.ts`, and `ai.ts` to verify JWT identity (`req.userId`), ignore client-supplied user IDs, return `404` when absent, and explicitly deny cross-user read/update/delete access with `403 FORBIDDEN`.

## 5. Floating Chat UX & Navigation Changes
- Removed permanent `Nemo AI` bottom tab ([_layout.tsx](file:///c:/Users/Admin/Documents/nemo-ai/mobile/src/app/\(tabs\)/_layout.tsx), deleted `(tabs)/chat.tsx`), leaving 5 clean tabs: **Home | Activity | Budgets | Savings | Settings** with extra vertical padding (`height: 70`, `lineHeight: 16`) so descenders (`y`, `g`) never clip.
- Created persistent Zustand store ([chatSheetStore.ts](file:///c:/Users/Admin/Documents/nemo-ai/mobile/src/store/chatSheetStore.ts)) and [FloatingNemoChat.tsx](file:///c:/Users/Admin/Documents/nemo-ai/mobile/src/components/chat/FloatingNemoChat.tsx):
  - Circular mint/turquoise floating Nemo button positioned above the bottom-right tab bar across all 5 main tabs, with meaningful alert dot only for pending approvals or exceeded budgets, and `pointerEvents="none"` inside `Pressable` for reliable hit-testing.
  - Slide-up modal chat preserving conversation history across minimize/reopen and tab switches, keyboard avoidance (`KeyboardAvoidingView`), online/thinking indicator, suggestion pills, structured metric chips, approval-gated `PREVIOUS` vs `PROPOSED` cards, error/retry handling, conversation history shortcut, and state reset on logout.
  - Wired Dashboard (`Ask Nemo AI`, `Can I afford...?`), Budgets (`Ask Nemo to adjust a budget`), Savings (`Simulate saving ₹2,000/mo`), and Conversation History entries into `useChatSheetStore.openChat(...)`, and bumped scroll `paddingBottom: 100` across tabs so scrollable controls clear the floating button.

## 6. Known Limitations
- **Live OpenRouter LLM:** `OPENROUTER_API_KEY` is still unset locally and on Render (`https://nemo-ai-z7f7.onrender.com`), so backend AI continues using the verified deterministic grounded intent-and-tool orchestrator (`deterministic-fallback`).
- **Password Reset Email Flow:** No email delivery provider is configured; UI states this honestly.
- **Physical Android Hardware QA & Screen Recording:** Verification of V4 ran via Vitest + Supertest (`10/10`), mobile-viewport browser testing (`0` console errors), `tsc --noEmit`, `expo-doctor` (`20/20`), and Android `.hbc` / EAS cloud APK compilation; on-device `.apk` installation and video recording require a physical Android device.
- **Render Deployment Sync:** Updated backend auth/chatbot changes (`RevokedToken` table + intent router) must be pushed to GitHub (`origin/main`) to redeploy `https://nemo-ai-z7f7.onrender.com` before testing the live V4 features against the Render URL.

## 7. Tests Executed & Actual Results
- **Backend (`c:\Users\Admin\Documents\nemo-ai\backend`):**
  - `npx prisma validate && npx prisma db push && npm run prisma:generate` -> Passed (SQLite schema synced, Prisma Client `v5.22.0`).
  - `npx prisma validate --schema=prisma/schema.postgresql.prisma && npm run build:render` -> Passed (`0` errors, verified Render PostgreSQL production build).
  - `npm test` (`vitest run`, `tests/api.test.ts`) -> **10 / 10 passed** (`6.77s` test run / `16.00s` total):
    - Verified 12-char strong passphrase enforcement + rejection of short/common passwords (`WEAK_PASSWORD` 400).
    - Verified identical generic `401` error message on unknown email vs wrong password (anti-enumeration).
    - Verified server-side JWT revocation on `POST /api/auth/logout` (`401` on subsequent `/api/auth/me`).
    - Verified User A vs User B cross-user `403 FORBIDDEN` denial across transactions, budgets, savings goals, and conversations, plus rejection of client-supplied `userId` spoofing.
    - Verified all 10 required chatbot intents (`My name` with & without name set, `Give me my profile view`, `Hello`, `How much money do I have left this month?`, `Where am I spending the most?`, `Show my latest transactions`, `How much have I saved?`, `Can I afford a ₹10,000 purchase?`, `Increase my food budget`, `What is my email address?`).
  - `npm run typecheck` & `npm run build` -> Passed (`0` errors).
- **Mobile (`c:\Users\Admin\Documents\nemo-ai\mobile`):**
  - `npx tsc --noEmit` -> Passed (`0` errors).
  - `npx --yes expo-doctor` -> **20 / 20 checks passed**.
  - `npx expo export --platform android` -> Passed (`2,197` modules, `52` assets, `entry-a099308508e10a4c12347c44e267668e.hbc`).
  - `npx expo export --platform web` -> Passed (`1,709` modules across 16 chunks, `43` assets).
  - Live browser E2E (`http://localhost:8081` + `http://localhost:4000`, `0` console errors): Verified unknown-email login anti-enumeration error + `"Create an account"`, `"Weak"` vs `"Strong"` passphrase strength meter + confirm mismatch, 5-tab bar (`Home`, `Activity`, `Budgets`, `Savings`, `Settings`) with no `Nemo AI` tab, Floating Nemo Chat button over tabs without blocking Settings `Log Out`, persistent conversation across minimize/tab-switch/reopen, and intent-specific replies (`final_step_32.png`). Post-browser polish added `pointerEvents="none"` inside the FAB pressable and extra tab label `lineHeight: 16`, followed by full `tsc`, `expo-doctor`, Android `.hbc` export, and EAS APK build.

## 8. Android APK Build (V4)
- **Build ID:** `90330761-30f0-420c-a92b-d3ab1124cd4c`
- **Status:** `FINISHED`
- **Platform & Identifier:** `ANDROID` · `com.nemoai.finance` · `appBuildVersion: "4"` (`versionCode: 4`)
- **API URL Configured:** `https://nemo-ai-z7f7.onrender.com`
- **Download Link:** https://expo.dev/artifacts/eas/7DU4K5XmDp4QkAnkvhIzQs3ZpfcBMEMliFSijZhys5U.apk

## 9. V4 Files Changed
- **Backend Created:** `backend/src/utils/passwordPolicy.ts`, `backend/src/utils/ownership.ts`
- **Backend Modified:** `backend/prisma/schema.prisma`, `backend/prisma/schema.postgresql.prisma`, `backend/src/middleware/auth.ts`, `backend/src/routes/auth.ts`, `backend/src/routes/ai.ts`, `backend/src/routes/transactions.ts`, `backend/src/routes/income.ts`, `backend/src/routes/budgets.ts`, `backend/src/routes/savings.ts`, `backend/src/routes/conversations.ts`, `backend/src/routes/statements.ts`, `backend/src/services/aiAgent.ts`, `backend/tests/api.test.ts`
- **Mobile Created:** `mobile/src/utils/passwordPolicy.ts`, `mobile/src/store/chatSheetStore.ts`, `mobile/src/components/chat/FloatingNemoChat.tsx`
- **Mobile Modified:** `mobile/app.json` (`versionCode: 4`), `mobile/src/app/auth.tsx`, `mobile/src/app/(tabs)/_layout.tsx`, `mobile/src/app/(tabs)/index.tsx`, `mobile/src/app/(tabs)/transactions.tsx`, `mobile/src/app/(tabs)/budgets.tsx`, `mobile/src/app/(tabs)/savings.tsx`, `mobile/src/app/(tabs)/settings.tsx`, `mobile/src/app/conversations.tsx`, `mobile/src/store/authStore.ts`
- **Mobile Removed:** `mobile/src/app/(tabs)/chat.tsx`
- **Docs Created:** `V4_CHANGELOG.md`
