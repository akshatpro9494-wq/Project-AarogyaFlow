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
- **Backend & Serverless API (`server.ts`, `api/*`, `src/server/*`)**:
  - Shared request handlers in `src/server/apiHandlers.ts` back both Express (`server.ts` on port `3000` for AI Studio preview / local dev) and Vercel Serverless Functions (`api/health.ts`, `api/ai/navigate.ts`, `api/ai/translate.ts`, `api/ai/admin-summary.ts`, `api/places/ratings.ts`).
  - Rate-limited, Zod-validated server-side Gemini calls (`gemini-4-hydrogen`) and optional uncached live hospital aggregate lookup via `/api/places/ratings` (`Cache-Control: no-store`, `"Powered by Google"` attribution).
- **Firebase Integration (`firebase-applet-config.json`, `firestore.rules`, `storage.rules`)**:
  - Firebase Auth (Google Sign-In) with onboarding updating only allowed profile fields (`requestedRole`, `displayName`, `locality`, `ageYears`, `accessibilityNeeds`, `onboardingCompleted`) while preserving immutable `role`, `email`, and `createdAt`.
  - Cloud Firestore security rules verify platform administrators out-of-band via `/admins/{uid}` (zero hardcoded emails) and lock unused prototype operational collections (`/appointments`, `/publicQueue`, `/conversations`, `/reviews`) against client writes.
  - Cloud Storage rules (`storage.rules`) isolate `/doctorCertificates/{uid}/{fileName}` to verified email owners or `admin` custom claims; demonstration certificates stay strictly in browser-local IndexedDB (`src/utils/demoCertStorage.ts`) and are never uploaded to Firebase Storage.

---

## 2. Four-Tier Data Authenticity Model

AarogyaFlow enforces strict separation between verified public healthcare information and synthetic demonstration workflows:

1. **Source-Verified (`dataCategory: 'source-verified'`)**: **16** Jabalpur hospitals (`9` verified, `7` partially verified with explicit `fieldVerification` caveats) and **75** publicly listed doctors (`68` verified, `7` partially verified) compiled from official hospital portals and Jabalpur NIC/NHP directories.
2. **Live (`dataCategory: 'live'`)**: Real Firebase Authentication, Cloud Firestore persistence for user onboarding, family profiles, and credential metadata submissions (`/doctorVerifications`), plus optional uncached live Google Places aggregate hospital ratings (`/api/places/ratings`). Hospital ratings are never persisted and never copied onto individual doctors.
3. **Demonstration (`dataCategory: 'demonstration'`)**: Isolated `demo_*` namespace hospitals, doctors, appointments, queues, messages, reviews, and audit logs for competition evaluation without misrepresenting real Jabalpur clinics. Demo edits sync across tabs within the same browser (`localStorage` + `BroadcastChannel`), not across separate devices.
4. **Unavailable**: Consultation fees, individual doctor ratings, and live queue sizes for non-participating real hospitals are explicitly marked **Unavailable** / **Not yet rated** and are never fabricated.

---

## 3. Environment Setup & Running Locally

1. **Install dependencies** (Node.js `22.x`):
   ```bash
   npm install
   ```
2. **Environment variables** (configure via AI Studio Secrets, `.env`, or Vercel Project Environment Variables):
   - `GEMINI_API_KEY`: Enables `/api/ai/navigate`, `/api/ai/translate`, and `/api/ai/admin-summary`. When unset or restricted, the app stays fully functional with deterministic speciality/treatment discovery and statistical forecasting.
   - `GOOGLE_PLACES_API_KEY` (optional, server-side only): Enables live uncached hospital aggregate rating lookups on `/api/places/ratings`. Never exposed to client bundles.
   - `APP_URL`: Runtime deployment URL.
   - `VITE_GOOGLE_MAPS_API_KEY` (optional, public browser key): Live Google Maps JavaScript rendering; built-in verified Jabalpur coordinate map remains active without a key.
3. **Run development server (port 3000)**:
   ```bash
   npm run dev
   ```
4. **Run automated unit & security-rule tests**:
   ```bash
   npm test
   ```
5. **Typecheck, security-rule lint & production build**:
   ```bash
   npm run lint
   npx eslint firestore.rules
   npm run build
   ```

---

## 4. Vercel Deployment Configuration

AarogyaFlow builds as a Vite static SPA paired with Node.js `22.x` serverless API routes (`/api/*`) configured via `vercel.json` and `package.json`:

- **Framework Preset**: `Vite` (`vercel.json` -> `"framework": "vite"`)
- **Node.js Version**: `22.x` (`package.json` -> `"engines": { "node": "22.x" }`)
- **Install Command**: `npm install`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **SPA Routing & API Isolation (`vercel.json`)**:
  - Negative lookahead rewrite `/((?!api/|assets/|src/assets/|favicon\\.ico|robots\\.txt).*) -> /index.html` preserves direct navigation and browser refreshes on all React Router routes without intercepting `/api/*` serverless endpoints or static assets.
  - Response header `Cache-Control: no-store` is applied on `/api/(.*)`.
- **Vercel Environment Variables**:
  - `GEMINI_API_KEY` (Server-side — Production & Preview)
  - `GOOGLE_PLACES_API_KEY` (Optional server-side — Production & Preview)
  - `VITE_GOOGLE_MAPS_API_KEY` (Optional client-side — Production & Preview)
- **Firebase Authorized Domains & Admin Provisioning**:
  1. In **Firebase Console -> Authentication -> Settings -> Authorized domains**, add your Vercel production domain (`<project>.vercel.app` / custom domain) and preview domains alongside `localhost` and the Google AI Studio preview origin.
  2. To grant live Firestore Platform Admin permissions (`isAdmin()`), create a document at `/admins/{uid}` in Cloud Firestore out-of-band via Firebase Console or Admin SDK (never via client code).

---

## 5. Competition Demonstration Guide

Use the **Competition Demo Role Switcher** in the left sidebar (or **Guided Tour (0/14)** drawer):
1. **Patient Flow**: Go to **Find Care**, choose a speciality (e.g., *Cardiology*) or treatment, inspect the explainable ranking breakdown, and book a participating `demo_*` doctor to receive an `AF-*` token.
2. **Queue & Bilingual Chat**: Visit **My Queue** to view your live wait-time range, anonymous queue strip, reschedule open slots, and send/translate EN/HI coordination messages.
3. **Doctor Workspace**: Switch demo role to **Doctor (Demo)** (or open **Workspaces**), accept pending requests, toggle operational state, call next patient, and complete consultations.
4. **Hospital Admin & Walk-in Parity**: Switch to **Hospital Admin (Demo)** to register walk-in patients, confirm staff clinical urgency with mandatory audit reason, adjust registration counters, and review hourly demand forecasts.
5. **Platform Admin & Verification**: Switch to **Platform Admin (Demo)** to inspect doctor credential submissions, preview local synthetic IndexedDB documents, review moderation queue, and inspect immutable governance audit logs.
6. **Simulation Lab**: Run **Baseline FIFO vs AarogyaFlow** with reproducible seeds, consultation horizon breakdown, and timeline replay.
7. **Emergency 112**: Accessible anytime via the header **Emergency 112** button without login or queue token.

---

## 6. Clinical Safety & Prototype Disclaimer

- AarogyaFlow provides **navigation and queue coordination support only**. It never diagnoses medical conditions, prescribes treatment, or performs automated emergency triage.
- This software is a competition/academic prototype and holds **no formal partnership or real-time operational feed** from listed Jabalpur hospitals.

---

## 7. Verification Summary

Detailed command results, browser verification records, directory verification counts, and known environment limitations are recorded in `VERIFICATION_REPORT.md`.


