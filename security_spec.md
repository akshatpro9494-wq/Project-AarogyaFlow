# AarogyaFlow Security Specification (Payload-First TDD)

## 1. Data Invariants

1. **No Self-Privilege Escalation**: Newly registered users are assigned `role: "patient"`. Users may update `requestedRole` (`patient` | `doctor_applicant` | `hospital_admin_applicant`) during onboarding, while `role` and `createdAt` remain strictly immutable to non-admin clients. Admin status requires an entry in `/admins/{uid}` provisioned out-of-band (Firebase Console / Admin SDK) — no personal email addresses are hardcoded in rules.
2. **PII Isolation & Safe Error Telemetry**: User profile fields (`email`, `locality`, `ageYears`, `accessibilityNeeds`) in `/users/{userId}` and `/users/{userId}/family/{memberId}` are readable only by the owning user or verified `isAdmin()`. `handleFirestoreError` never logs user email addresses or PII.
3. **Anonymous Public Queue**: `/publicQueue/{entryId}` exposes only anonymous `token`, `position`, `estimatedWaitMin/Max`, and `queueStatus`—never patient names, emails, or clinical notes.
4. **Disabled Unused Production Client Writes**: While operational workflows (appointments, queue, chat, reviews) run in isolated client demonstration mode (`demo_*`), client-side `create`, `update`, and `delete` writes on `/appointments`, `/publicQueue`, `/conversations`, `/conversations/{id}/messages`, and `/reviews` are locked (`if false`).
5. **Doctor Verification Immutability by Applicant**: A doctor applicant submitting `/doctorVerifications/{id}` cannot set `status: "verified"` directly; only `isAdmin()` may transition verification status to `verified`, `rejected`, or `suspended`. Synthetic demonstration certificate files are kept strictly in browser-local IndexedDB and never uploaded to production Storage.
6. **Admin-Only Audit Trail & Admin Registry Protection**: `/admins/{adminUid}` denies all client writes (`if false`); `/auditLogs/{logId}` restricts creates strictly to `isAdmin()` with immutable `update, delete: if false`.
7. **Storage Certificate Isolation**: `/doctorCertificates/{uid}/{fileName}` enforces verified email, owner UID or `request.auth.token.admin == true` custom claim, allowed extension/MIME (`application/pdf`, `image/jpeg`, `image/png`), and `1B .. 5MB` size limits.
8. **Server Timestamp Integrity**: `createdAt` and `updatedAt` must equal `request.time`, and `createdAt` is immutable on update.

## 2. "Dirty Dozen+" Adversarial Payloads (Expected: PERMISSION_DENIED)

1. **Privilege Escalation on Create**: `POST /users/u1` with `{ role: "platform_admin", ... }` by non-admin.
2. **Privilege Escalation on Update**: `PATCH /users/u1` with `{ role: "doctor" }` or `{ createdAt: ... }` by user `u1`.
3. **Shadow Field Injection**: `POST /users/u1` with `{ uid: "u1", ..., isSuperAdmin: true }`.
4. **Unverified Email Bypass**: User or admin with `email_verified: false` attempting write.
5. **Cross-User PII Read**: User `u2` attempting `GET /users/u1` or `GET /users/u1/family/f1`.
6. **Blanket Collection Scrape**: Unauthenticated or non-owner `LIST /users` or `LIST /doctorVerifications` without UID filter.
7. **Doctor Self-Verification**: Applicant creating `/doctorVerifications/v1` with `{ status: "verified" }`.
8. **ID Poisoning**: Document ID > 128 chars or containing `../` or `$` (`isValidId` failure).
9. **Oversized String / File DoS**: `fullName` > 120 chars or `certificateSizeBytes` > 5242880.
10. **Admin Registry Tampering**: Non-admin (or even admin client) attempting `POST /admins/u1`.
11. **Non-Admin Audit Log Forgery**: Ordinary user `u1` attempting `POST /auditLogs/log1`.
12. **Client Write to Locked Prototype Operational Collections**: Client attempting write to `/appointments/a1`, `/publicQueue/q1`, `/conversations/c1`, `/conversations/c1/messages/m1`, or `/reviews/r1`.
