# Nemo AI — Recording-Ready Demo Walkthrough (2:30)

## Local Environment Setup Before Recording
1. **Terminal 1 (Backend)**:
   ```powershell
   cd c:\Users\Admin\Documents\nemo-ai\backend
   npm run prisma:seed
   npm run dev
   ```
2. **Terminal 2 (Mobile / Web / Android Emulator)**:
   ```powershell
   cd c:\Users\Admin\Documents\nemo-ai\mobile
   $env:EXPO_NO_TELEMETRY="1"
   npx expo start
   ```
   *(Open in Android Emulator `a`, Expo Go QR, or Web `w` in a mobile viewport `390×844`.)*

---

## 2:30 Screen-by-Screen Recording Flow

1. **0:00–0:20 — Splash & Demo Entry (`/`, `/intro`)**
   - Launch app -> Splash (`"Nemo AI — Your money, understood."`) -> transitions to Introduction.
   - Highlight the four pillars above the fold and tap **Explore Demo Account (Sample Data)** (or show Sign Up -> 6-step resumable Onboarding).
2. **0:20–0:55 — Personalised Dashboard (`/(tabs)`)**
   - Point out the deep-teal Hero Balance Card (`₹34,402` available this month, `₹85,000` recorded income, `₹43,098` recorded expenses, `₹1.45L` savings) with explicit `Recorded` and `Cashflow Estimate` labels.
   - Scroll briefly past **Daily Financial Check-In**, **Category Donut Chart**, **Nemo Milestones Earned**, and **Personalised Insights**.
3. **0:55–1:25 — Transactions, Budgets & Savings (`Activity`, `Budgets`, `Savings`)**
   - Open **Activity**: show date-grouped ledger (`14 DEC`, `12 DEC`), tap **+ Add**, log `"Coffee"` `₹250` under `Food & Dining`, show `"Transaction added to ledger."` toast, then delete it via the trash icon.
   - Open **Budgets**: show `Over limit · 120%` (Shopping) and `Approaching limit` / `On track` badges.
   - Open **Savings**: show circular SVG progress rings (`58%` Emergency Fund, `35%` Japan Trip) and recent contributions.
4. **1:25–2:15 — Nemo AI Chat, Affordability & Approval Flow (`Nemo AI`)**
   - Open **Nemo AI**: ask **"Can I afford headphones for ₹4,500?"** -> show structured metric pills (`Purchase ₹4,500`, `Cashflow After ₹29,902`, `Shopping Budget ₹5,200 over`) and the cashflow vs bank-balance explanation.
   - Ask **"Reduce my Shopping budget to ₹3,000"** -> show the **Previous (`₹3,500`) vs Proposed (`₹3,000`)** approval card.
   - Tap **Confirm Change** (or **Cancel**), show Nemo's confirmation message, and switch to **Budgets** to verify the live update.
5. **2:15–2:30 — Settings & Close (`Settings`)**
   - Open **Settings**: show persisted notification toggles, **Privacy & Data Safety** summary, and **Log Out**.
