# AarogyaFlow v1.1 — Verification & Hardening Report

Date: 2026-12-01  
Repository Scope: React 19 + TypeScript + Vite + Tailwind CSS v4 + Express / Vercel Serverless + Firebase (Firestore & Auth)

---

## 1. Automated Verification Commands

| Check | Command | Result |
| --- | --- | --- |
| Deterministic Engines & Security Rule Structural Suite | `npm test` (`tsx --test src/core/engines.test.ts firestore.rules.test.ts`) | **15/15 passed**, 0 failed |
| TypeScript Type Check | `npm run lint` (`tsc --noEmit`) | **0 errors** |
| Firestore Rules Security Linter | `npx eslint firestore.rules` | **0 errors, 0 warnings** |
| Production Static Build | `npm run build` (`vite build`) | **Succeeded** (`dist/` generated) |
| Firestore Security Rules Deployment | `fax.DeployRules` | **Deployed** to project `nimble-groove-w5v9p`, database `ai-studio-c9f3a4ea-fc91-4fda-91a1-091f9380528a` |

---

## 2. Live API Endpoint Checks (`http://localhost:3000`)

- `GET /api/health`
  - Status: `200 OK`
  - Headers: `Cache-Control: no-store`
  - Observed payload: `{"status":"ok","geminiConfigured":true,"placesApiConfigured":false,"timestampIso":"2026-12-01T10:51:16.473Z"}`
- `GET /api/places/ratings?hospitalName=Victoria+District+Hospital&locality=Civil+Lines`
  - Status: `200 OK`
  - Headers: `Cache-Control: no-store`
  - Observed payload: `{"available":false,"configured":false,"reason":"Live Google Places ratings are disabled until GOOGLE_PLACES_API_KEY is configured.","attribution":"Powered by Google"}`

---

## 3. Public Jabalpur Directory Audit (`src/data/jabalpurDirectory.ts`)

- **Hospitals**: `16` public source-verified records (`9` marked `verified`, `7` marked `partially_verified` with explicit `fieldVerification` status and `verificationNotes`).
- **Doctors**: `75` public source-verified listings (`68` marked `verified`, `7` marked `partially_verified` with explicit `fieldVerification` status and `verificationNotes`).
- **Non-Fabrication Guarantees**:
  - Consultation fees, individual doctor ratings, and live queue depths for non-participating real hospitals remain explicitly marked `Unavailable` / `Not yet rated`.
  - Aggregate hospital ratings from live Google Places lookups are never cached/persisted and never copied onto individual doctor records.

---

## 4. Security & Storage Hardening Summary

- **No Hardcoded Admin Emails**: Removed personal email literals from `firestore.rules` and `src/firebase.ts`. `isAdmin()` checks out-of-band `/admins/$(request.auth.uid)` entries; `handleFirestoreError` strips email PII.
- **Authenticated Onboarding Alignment**: `updateFirebaseUserRoleOnboarding` preserves immutable `role`, `email`, and `createdAt` fields while permitting onboarding profile fields and `requestedRole` (`patient` | `doctor_applicant` | `hospital_admin_applicant`).
- **Locked Prototype Operational Collections**: Client-side writes on `/appointments`, `/publicQueue`, `/conversations`, `/conversations/{id}/messages`, and `/reviews` are denied (`if false`) in `firestore.rules` while demonstration operations run in isolated client-side `demo_*` storage.
- **Synthetic Certificate Isolation**: Demo doctor verification files (`PDF`/`PNG`/`JPEG`) are stored solely in browser-local IndexedDB (`src/utils/demoCertStorage.ts`) with a synthetic attachment preview modal in Platform Admin, never uploaded to Firebase Storage. Live Firestore verification submissions record metadata only (`/doctorVerifications`) and require `/admins/{uid}` review.

---

## 5. Headless Chromium Verification (`playwright-cli`)

- **Routes & Viewports Verified**: All 8 routes (`/`, `/discover`, `/hospitals`, `/queue`, `/workspaces`, `/simulation`, `/emergency`, `/governance`) loaded directly and across reloads at desktop (`1440x900`), tablet (`768x1024`), and mobile (`390x844`) with `0` console errors, `0` console warnings, and `0` horizontal overflow (`scrollWidth <= innerWidth`).
- **Interactive End-to-End Flows Verified**:
  - **Find Care (`/discover`)**: Empty-state filter recovery (`Reset Filters`), participating Cardiology ranking breakdown, appointment booking modal -> synchronous `AF-*` token generation -> redirect to `/queue`.
  - **My Queue & Chat (`/queue`)**: Token display, EN/HI message logging, open-slot appointment rescheduling (`rescheduled` transition with duplicate-slot disabling), and verified review submission after consultation completion.
  - **Operational Workspaces (`/workspaces`)**: Desktop single-row tab alignment, Doctor `Accept & Queue` -> `Call Next Patient` -> `Complete Consultation`, synthetic PNG certificate upload -> Platform Admin IndexedDB preview modal -> `Verify`, Hospital Admin `emergency_bypass` walk-in registration.
  - **Hospitals & Live Places (`/hospitals`)**: Hospital filter reset empty state, Hospital Detail panel, uncached Google Places check rendering explicit `"Powered by Google"` attribution and unavailable-key notice.
  - **Simulation Lab (`/simulation`)**: Seeded `Baseline FIFO vs AarogyaFlow` comparison, `Consultations Completed` and `In Consultation at Horizon End` horizon breakdown, dark theme, and Hindi (`HI`) toggle.

---

## 6. Known Limitations & Unverified External Integrations

- **Firebase Local Emulator Suite**: Not executed in this container because `java` is not installed (`java: not found`). Rules were validated instead using `npx eslint firestore.rules`, `firestore.rules.test.ts`, and `fax.DeployRules` live deployment.
- **Google Places Live Rating Fetch**: `GOOGLE_PLACES_API_KEY` is unset in the sandbox (`placesApiConfigured: false`), so live Google Places HTTP responses are verified only up to the unconfigured fail-closed response (`configured: false`, `"Powered by Google"` attribution).
- **Gemini Live Responses**: Sandbox `GEMINI_API_KEY` has restricted token scope (`HTTP 403 ACCESS_TOKEN_SCOPE_INSUFFICIENT`) when invoked from this container; server routes catch failures cleanly without exposing stack traces.
- **Interactive Google OAuth Popup & Maps JS Rendering**: Google Sign-In popup flows and paid Maps JS tile rendering require live user credentials and browser OAuth consent outside headless Chromium.
- **Demo Synchronization Scope**: Demonstration appointments, queues, messages, and verification queue entries sync across tabs within the same browser (`localStorage` + `BroadcastChannel`), not across separate user devices.
