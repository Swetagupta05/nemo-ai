# Nemo AI — Known Limitations

1. **Original Nemo Character Artwork (`nemo-waving.png`, `nemo-jar.png`)**
   - **Status**: Missing from workspace (`c:\Users\Admin\Documents\nemo-ai` was initially empty).
   - **Handling**: Per strict character identity rules, no generated mascot, emoji, or redrawn character was substituted. `NemoCharacter` renders an honest missing-asset frame until `nemo-waving.png` and `nemo-jar.png` are placed in `mobile/assets/nemo/` and `node scripts/sync-nemo-assets.js` is run from `mobile/`.

2. **Database & Managed Cloud Credentials**
   - **Status**: No local PostgreSQL, Docker, `.env`, or Supabase/Neon `DATABASE_URL` was available in the environment.
   - **Handling**: Local development and integration tests run on SQLite via Prisma (`backend/prisma/schema.prisma`). A production-ready PostgreSQL schema is provided at `backend/prisma/schema.postgresql.prisma` for managed PostgreSQL deployment.

3. **OpenRouter API Key (`OPENROUTER_API_KEY`)**
   - **Status**: Not set in the environment.
   - **Handling**: When `OPENROUTER_API_KEY` is configured on the server, `backend/src/services/aiAgent.ts` uses OpenRouter tool calling with the configured `OPENROUTER_MODEL`. When absent, the server uses a deterministic intent-to-tool orchestrator grounded in the exact same backend financial calculation engine and approval-gated mutation flow (`grounding.mode = "deterministic_fallback"`).

4. **OCR for Scanned/Image-Only PDFs**
   - **Status**: No external OCR engine (Tesseract/Vision API) is configured.
   - **Handling**: Digital text-based PDF bank statements are parsed via `pdf.js` (`pdf-parse`) with transaction normalization, categorization, confidence scoring, and duplicate detection. Scanned image-only PDFs are detected cleanly (`extractionMethod: "ocr-unavailable"`) and return clear user-facing guidance to use a digital PDF or manual entry.

5. **Voice Onboarding & Background Push Notifications**
   - **Status**: Managed Expo Go lacks a built-in offline speech-to-text native module, and remote background push notifications require FCM/APNs credentials plus an EAS project.
   - **Handling**: Onboarding Step 6 provides a natural-language text/keyboard-dictation parser fallback that extracts income, housing, groceries, and savings figures for review before saving. Notification preferences persist in the database and local on-device scheduled reminders are supported via `expo-notifications` on native builds.

6. **EAS Cloud Android APK Build**
   - **Status**: `mobile/app.json` and `mobile/eas.json` are configured (`preview` profile builds an Android APK), and no local Android SDK or `EXPO_TOKEN` / EAS authentication session is present in the environment.
   - **Next Step**: Authenticate with `npx eas-cli@latest login` and run `npx eas-cli@latest build -p android --profile preview` inside `mobile/`.
