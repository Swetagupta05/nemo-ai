# Nemo AI — Known Limitations

1. **Supplied Animation Source Files (`nemo-wave.gif` & `android-icon-monochrome.png`)**
   - **Status**: `nemo-wave.gif` inside `nemo-ai-finishing-pack.zip` contained corrupted magenta/lime zoomed frames, and `android-icon-monochrome.png` was a jagged threshold crop of only eyes/mouth; `nemo-wave-animated.gif` was not present in accessible workspace folders.
   - **Handling**: Reconstructed clean `384×384` shoulder-pivoted PNG layers (`nemo-body.png`, `nemo-arm.png`, `nemo-rays.png` — `86 KB` total) and a crisp `46 KB` `nemo-wave-animated.gif` directly from the original `nemo-waving.png` artwork (`512×512`) while preserving 100% of Nemo's face, highlights, cheeks, smile, and proportions; omitted jagged `monochromeImage` from `app.json`.

2. **OpenRouter API Key (`OPENROUTER_API_KEY`)**
   - **Status**: Unset locally and on the Render deployment (`https://nemo-ai-z7f7.onrender.com/health` reports `aiConfigured: false`, `aiModel: "deterministic-fallback"`).
   - **Handling**: Set `OPENROUTER_API_KEY` (and optional `OPENROUTER_MODEL`) in Render environment variables to activate live OpenRouter tool calling (`22s` server timeout + automatic deterministic fallback on failure).

3. **OCR for Scanned/Image-Only PDFs**
   - **Status**: No external OCR engine (Tesseract/Vision API) is configured.
   - **Handling**: Digital PDF bank statements extract via `pdf.js` (`pdf-parse`) with normalization, categorization, confidence scoring, duplicate detection, inline editing, and explicit user confirmation; image-only scanned PDFs return `extractionMethod: "ocr-unavailable"` guidance cleanly.

4. **Voice Onboarding (Native Android vs Web) & Remote Push Notifications**
   - **Status**: Web Onboarding Step 6 integrates browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) with permission/error handling, whereas Android APK builds rely on OS keyboard microphone dictation + manual summary parsing because no offline native STT package is bundled. Remote FCM/APNs push requires external credentials.
   - **Handling**: Local on-device `expo-notifications` reminders and database-persisted preferences work cleanly and are honestly documented in Settings and Onboarding.

5. **Physical Android Device Testing & Screen Recording**
   - **Status**: Latest `versionCode: 3` signed APK built via EAS (`https://expo.dev/artifacts/eas/JwTuGnEYTWU24A52bpDsNj3uuvQuW-fb6vUIDd_dVwc.apk`), and UI/API flows were verified on `390×844` mobile browser + Render smoke tests + `2,195`-module Android Metro export.
   - **Remaining Manual Step**: Installing and screen-recording on a physical Android phone or emulator cannot run from this headless Windows CLI environment without attached device hardware.
