# Nemo AI — Final Submission Checklist

- [x] **Mobile App (`mobile/`)**: Expo SDK 58 + TypeScript + Expo Router + `expo-image` + Reanimated + TanStack Query + Zustand + React Hook Form + Zod + SecureStore + Notifications + Document Picker + SVG Charts.
- [x] **Real Animated Waving Nemo & 12 Lifecycle-Aware States**: Shoulder-pivoted layered Reanimated arm wave (`nemo-body.png` + `nemo-arm.png` + `nemo-rays.png`, `86 KB`) + Splash entrance-wave-idle choreography + `nemo-wave-animated.gif` (`46 KB`) + looping `nemo-jar.gif` (`111 KB`) + `AppState` & `useFocusEffect` animation pausing.
- [x] **Visual Design System & Android Branding**: Warm cream (`#FDF5EC` / `#FAF8F4`) + deep editorial teal (`#16877C` → `#0D4E49`), Nemo `icon.png`, `splash-icon.png`, `favicon.png`, adaptive icon (`versionCode: 3`).
- [x] **Backend API (`backend/`) & Render PostgreSQL**: Live at `https://nemo-ai-z7f7.onrender.com` (Express + TypeScript + Prisma PostgreSQL + Zod + Helmet + CORS + rate limits + JWT + `bcryptjs` + cross-user ownership guards).
- [x] **Security, Timeout & Error Resilience**: `22s` OpenRouter `AbortController` timeout, `28s`/`45s` client timeouts, `/health` pre-warm, non-destructive session handling on network timeouts, form date/currency validation, and error retry `EmptyState` across tabs.
- [x] **Automated & Live Verification**: `prisma validate`, Vitest + Supertest (`9/9`), `backend` `tsc` + build, `mobile` `tsc --noEmit` (`0` errors), `expo-doctor` (`20/20`), Android `.hbc` export (`2,195` modules), live Render smoke test, and `390×844` browser inspection (`0` console errors, PDF icon `359.2px <= 390px`).
- [x] **Cloud Android APK (`eas build --profile preview`, `versionCode: 3`)**: Built cleanly (`4f7b20bf-d9db-4283-a083-3318468f7cf3`, `https://expo.dev/artifacts/eas/JwTuGnEYTWU24A52bpDsNj3uuvQuW-fb6vUIDd_dVwc.apk`).
- [ ] **OpenRouter Live API Key (`OPENROUTER_API_KEY`)**: Optional/external — unset on Render/local; deterministic grounded engine active.
- [ ] **Physical Android Device Install & Demo Video Recording**: Install v3 APK from link above on Android hardware/emulator and record walkthrough per `FINAL_DEMO_SCRIPT.md`.
