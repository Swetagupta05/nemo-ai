# Nemo AI — Final Submission Checklist

- [x] **Mobile App (`mobile/`)**: Expo SDK 58 + TypeScript + Expo Router + Reanimated + TanStack Query + Zustand + React Hook Form + Zod + SecureStore + Notifications + Document Picker + SVG Charts.
- [x] **Visual Design System**: Warm porcelain cream (`#FBF9F4`) + deep editorial teal (`#16877C` → `#0D4E49`) + soft mint (`#E7FAF5`) surfaces, `ToastBanner`, `Badge`, `BottomSheetModal`.
- [x] **12-State `NemoCharacter` Choreography**: `idle`, `greeting`, `thinking`, `listening`, `speaking`, `happy`, `concerned`, `saving`, `success`, `celebrating`, `encouraging`, `confused`.
- [x] **Backend API (`backend/`)**: Express + TypeScript + Prisma + Zod + Helmet + CORS + rate limiting + JWT + `bcryptjs` + cross-user ownership guards.
- [x] **Deterministic Financial & Insights Engines**: `financeEngine.ts`, `insightsEngine.ts`, `getDailyCheckInAndMilestones`, `analyzeAffordability`, `simulateSavingsScenario`.
- [x] **Statement Intelligence Pipeline**: PDF validation, `pdf.js` (`Uint8Array`) extraction, normalization, categorization, confidence scoring, duplicate detection, inline edits, confirmation persistence.
- [x] **AI Tool-Calling & Approval-Gated Mutations**: OpenRouter tool gateway + deterministic grounded fallback + `Previous` vs `Proposed` UI confirmation.
- [x] **Automated & Live Verification**: Vitest + Supertest suite (9/9), TypeScript checks (`mobile` + `backend`), `expo-doctor` (20/20), Android `.hbc` & Web bundle export, and live mobile-viewport browser inspection.
- [ ] **Original Nemo PNGs (`nemo-waving.png`, `nemo-jar.png`)**: Missing from workspace; awaiting developer drop-in into `mobile/assets/nemo/` + `node scripts/sync-nemo-assets.js`.
- [ ] **OpenRouter Live API Key (`OPENROUTER_API_KEY`)**: Not set in environment; deterministic grounded orchestrator active until key is added in `backend/.env`.
- [ ] **Cloud Android APK (`eas build`)**: `app.json` & `eas.json` ready; requires `npx eas-cli@latest login` + `npx eas-cli@latest build -p android --profile preview`.
- [ ] **Demo Video Recording**: Script ready at `FINAL_DEMO_SCRIPT.md`; record after placing original Nemo PNGs and building/running on device.
