# AarogyaFlow — Healthcare Coordination Ecosystem for Jabalpur, MP

*"The right doctor, at the right hospital, at the right time."*

AarogyaFlow is a full-stack outpatient coordination platform built to reduce hospital overcrowding, shorten prolonged waiting times, unify fragmented clinic discovery, and balance patient demand across Jabalpur's public and private healthcare facilities.

---

## 1. Architecture & Core Modules

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (`src/pages/*`, `src/components/LayoutShell.tsx`, `src/context/AarogyaContext.tsx`), lazy-loaded by route.
- **Deterministic Operational Engines (`src/core/*`)**:
  - `queueEngine.ts`: Staff-confirmed clinical urgency (`emergency_bypass > staff_urgent > priority_vulnerable > routine`), bounded waiting-time ageing, walk-in parity boost, and service-capacity wait-time range estimation.
  - `recommendationEngine.ts`: Eligibility checks (`verified`, operational status, freshness < 30 min) and explainable weighted ranking (Speciality Match 40%, Estimated Wait & Availability 30%, Distance 15%, Bayesian-damped Rating 15%).
  - `appointmentMachine.ts`: Validated appointment lifecycle state machine and slot conflict protection.
  - `forecastEngine.ts`: Interpretable hourly arrival and capacity curve model for hospital resource allocation.
  - `simulationEngine.ts`: Seeded Mulberry32 discrete-event simulator comparing Baseline FIFO against AarogyaFlow on identical demand, honestly reporting structural doctor-capacity deficits.
- **Backend (`server.ts`)**: Express + Vite middleware serving on port `3000` with rate-limited, Zod-validated Gemini endpoints (`/api/health`, `/api/ai/navigate`, `/api/ai/translate`, `/api/ai/admin-summary`). All Gemini calls run strictly server-side.
- **Firebase Integration (`firebase-applet-config.json`, `firestore.rules`, `storage.rules`)**: Firebase Auth (Google Sign-In), Cloud Firestore (user profiles, family dependants, appointments, queue entries, reviews, verification submissions, audit logs), and Storage rules for medical certificate uploads.

---

## 2. Four-Tier Data Authenticity Model

AarogyaFlow enforces strict separation between verified public healthcare information and synthetic demonstration workflows:

1. **Source-Verified (`dataCategory: 'source-verified'`)**: **16** Jabalpur hospitals and **75** publicly listed doctors compiled from official hospital websites and Jabalpur NIC directories (documenting names, addresses, departments, qualifications, and published helplines).
2. **Live (`dataCategory: 'live'`)**: Real Firebase Authentication and Cloud Firestore persistence for user onboarding, dependant profiles, and credential submissions.
3. **Demonstration (`dataCategory: 'demonstration'`)**: Isolated `demo_*` namespace hospitals, doctors, appointments, queues, messages, reviews, and audit logs for competition evaluation without misrepresenting real Jabalpur clinics.
4. **Unavailable**: Consultation fees, ratings, and live queue sizes for non-participating real hospitals are explicitly marked **Unavailable** / **Not yet rated** and are never fabricated.

---

## 3. Environment Setup & Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Environment variables** (configure via AI Studio Secrets or `.env`):
   - `GEMINI_API_KEY`: Enables `/api/ai/navigate`, `/api/ai/translate`, and `/api/ai/admin-summary`. When unset, the app stays fully functional with deterministic speciality/treatment discovery and statistical forecasting.
   - `APP_URL`: Runtime deployment URL.
   - `VITE_GOOGLE_MAPS_API_KEY` (optional): Live Google Maps JavaScript rendering; clean verified-coordinate fallback is active without a key.
3. **Run development server (port 3000)**:
   ```bash
   npm run dev
   ```
4. **Run automated unit & security-rule tests**:
   ```bash
   npm run test
   ```
5. **Typecheck & production build**:
   ```bash
   npm run lint
   npm run build
   ```

---

## 4. Competition Demonstration Guide

Use the **Competition Demo Role Switcher** in the left sidebar (or **Guided Tour (0/14)** drawer):
1. **Patient Flow**: Go to **Find Care**, choose a speciality (e.g., *Cardiology*) or treatment, inspect the explainable ranking breakdown, and book a participating `demo_*` doctor to receive an `AF-*` token.
2. **Queue & Bilingual Chat**: Visit **My Queue** to view your live wait-time range, anonymous queue strip, and send/translate EN/HI coordination messages.
3. **Doctor Workspace**: Switch demo role to **Doctor (Demo)** (or open **Workspaces**), accept pending requests, toggle operational state, call next patient, and complete consultations.
4. **Hospital Admin & Walk-in Parity**: Switch to **Hospital Admin (Demo)** to register walk-in patients, confirm staff clinical urgency with mandatory audit reason, adjust registration counters, and review hourly demand forecasts.
5. **Platform Admin & Verification**: Switch to **Platform Admin (Demo)** to inspect doctor credential submissions, review moderation queue, and immutable governance audit logs.
6. **Simulation Lab**: Run **Baseline FIFO vs AarogyaFlow** with reproducible seeds and timeline replay.
7. **Emergency 112**: Accessible anytime via the header **Emergency 112** button without login or queue token.

---

## 5. Clinical Safety & Prototype Disclaimer

- AarogyaFlow provides **navigation and queue coordination support only**. It never diagnoses medical conditions, prescribes treatment, or performs automated emergency triage.
- This software is a competition/academic prototype and holds **no formal partnership or real-time operational feed** from listed Jabalpur hospitals.

---

## 6. Verification Summary

- **Automated Unit & Security-Rule Tests (`npm run test` & `eslint firestore.rules`)**: 11/11 tests passed (`engines.test.ts` + `firestore.rules.test.ts`), 0 ESLint security rule findings.
- **TypeScript & Build (`npm run lint` & `compile_applet`)**: `tsc --noEmit` and Vite production build succeeded with 0 errors.
- **Public Jabalpur Directory Verified**: 16 hospitals and 75 publicly listed doctors documented with source URLs and `2026-12-01` verification dates; non-participating fees, ratings, and live queues remain explicitly `Unavailable`.
- **Headless Chromium Verification (`playwright-cli`)**: Verified desktop (`1440×900`) and mobile (`390×844`) layouts in light and dark mode with 0 console errors, 0 broken images, and 0 horizontal overflow across `/`, `/discover`, `/hospitals`, `/queue`, `/workspaces`, `/simulation`, `/emergency`, and `/governance`, including end-to-end Cardiology demo booking -> My Queue token/chat -> Doctor Workspace accept/complete -> Hospital Admin forecast -> Platform Admin verification queue -> Simulation Lab comparison.
- **Unverified / Environment-Limited External Integrations**: Live Gemini API calls returned HTTP `403 ACCESS_TOKEN_SCOPE_INSUFFICIENT` from the sandbox environment (gracefully caught with deterministic fallbacks), and interactive Google Sign-In popup and live Google Maps JS API rendering remain unverified in the headless container without live OAuth/Maps user credentials.

