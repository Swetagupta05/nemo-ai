# Nemo AI — Final Walkthrough Demo Script (3–4 Minutes)

## Setup Before Recording
- **Installed Android APK (`versionCode: 3`, `com.nemoai.finance`):** Connects automatically to `https://nemo-ai-z7f7.onrender.com` (first request may take ~15–25s if the Render free-tier service was idle).
- *(Optional Web/Expo Go local mode):* Start `backend/` (`npm run dev`) and `mobile/` (`npx expo start`).

---

## 3:30 Scene-by-Scene Checklist

1. **0:00–0:20 — Animated Nemo Startup & Intro (`/`, `/intro`)**
   - Launch **Nemo AI** showing the branded Nemo launcher icon and `#FAF8F4` splash screen.
   - Show the **Splash screen**: Nemo enters smoothly, **waves its right arm back and forth with golden motion rays pulsing**, settles into breathing idle (`"Ready"`), and transitions to **Intro** (`"Your money, understood."`).
2. **0:20–0:45 — Onboarding Flow (`/onboarding`)**
   - Tap **Get Started**, sign up (or show Sign Up validation), and walk through the 6-step conversational onboarding (`1 / 6` progress bar, quick income chips, Step 4 `jar` animation on Savings & Commitments, and Step 6 quick-summary entry / optional PDF prompt). Tap **Save & Resume Later** or proceed via **Demo Login**.
3. **0:45–1:15 — Demo Login & Personalised Dashboard (`/auth` → `/(tabs)`)**
   - Tap **Explore Demo Account (Sample Data)** (`demo@nemo.finance`).
   - Show the deep-teal Hero Balance Card (`₹34,402` Cashflow Estimate, `₹85,000` Recorded Income, `₹43,098` Recorded Expenses, `₹1.45L` Savings), **Daily Financial Check-In**, **Category Donut & Income vs Expense Charts**, **Nemo Milestones Earned**, and **Personalised Insights**.
4. **1:15–1:40 — Transactions (`/transactions`)**
   - Switch to **Activity**, add `"Coffee"` (`₹250` under `Food & Dining`), show the `"Ledger updated!"` animated Nemo reaction toast, then delete it cleanly.
5. **1:40–2:00 — Budgets & Savings Jar (`/budgets` → `/savings`)**
   - Open **Budgets** (`Shopping` `Over limit · 120%` with Nemo `concerned` state).
   - Open **Savings** to highlight the looping **`nemo-jar.gif` animation** (Nemo hugging the golden coin jar with blinking happy eyes + sparkles), circular SVG rings (`58%` Emergency Fund, `35%` Japan Trip), and `"Simulate saving ₹2,000/mo more"`.
6. **2:00–2:20 — PDF Statement Review (`/statement-upload`)**
   - Open **Import PDF**, pick a digital bank statement PDF, show confidence scores & duplicate flags, edit a row inline, and confirm persistence (noting that scanned image-only PDFs cleanly report `ocr-unavailable`).
7. **2:20–3:10 — Nemo AI Questions, Affordability & Approval Mutation (`/chat`)**
   - Ask **"How much money do I have left this month?"** → highlight grounded figures (`₹34,402`) and clean provenance label (`Deterministic engine · Recorded income & recorded transactions`).
   - Ask **"Can I afford headphones for ₹4,500?"** → point out structured metrics (`Purchase ₹4,500`, `Cashflow After ₹29,902`, `Shopping Budget`) and cashflow vs bank-balance clarity.
   - Ask **"Reduce my Shopping budget to ₹3,000"** → show **`PREVIOUS` (`₹3,500`) vs `PROPOSED` (`₹3,000`)**, tap **Confirm Change**, and verify Budgets updates live.
8. **3:10–3:30 — Settings, Notifications & Privacy (`/settings`)**
   - Open **Settings**, show database-persisted notification toggles, **Privacy & Data Safety**, **Conversation History**, and **Log Out**.
