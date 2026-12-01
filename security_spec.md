# AarogyaFlow Security Specification (Payload-First TDD)

## 1. Data Invariants

1. **No Self-Privilege Escalation**: A newly registered user cannot assign themselves `platform_admin`, `doctor`, or `hospital_admin` privileges; elevated roles require verified admin approval in `/admins/{uid}` or admin review.
2. **PII Isolation**: User profile fields (`email`, `locality`, `ageYears`, `accessibilityNeeds`) in `/users/{userId}` and `/users/{userId}/family/{memberId}` are readable only by the owning user or verified `isAdmin()`.
3. **Anonymous Public Queue**: `/publicQueue/{entryId}` contains only anonymous `token`, `position`, `estimatedWaitMin/Max`, and `queueStatus`—never patient names, emails, or clinical notes.
4. **Master Gate Messaging**: `/conversations/{conversationId}/messages/{messageId}` requires checking the parent `/conversations/{conversationId}` document so only `patientUid` or `doctorUid` (or `isAdmin()`) may read or send messages.
5. **Doctor Verification Immutability by Applicant**: A doctor applicant submitting `/doctorVerifications/{id}` cannot set `status: "verified"` directly; only `isAdmin()` may transition verification status to `verified`, `rejected`, or `suspended`.
6. **Verified Review Eligibility**: Creating `/reviews/{appointmentId}` requires `reviewId == incoming().appointmentId`, `incoming().patientUid == request.auth.uid`, and `get(/databases/.../appointments/$(appointmentId)).data.status == 'completed'`.
7. **Terminal Appointment State Locking**: Once an appointment reaches `completed`, `cancelled`, or `no_show`, non-admin clients cannot mutate its state or fields.
8. **Server Timestamp Integrity**: `createdAt` and `updatedAt` must equal `request.time`.

## 2. "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)

1. **Privilege Escalation on Create**: `POST /users/u1` with `{ role: "platform_admin", ... }` by non-admin.
2. **Privilege Escalation on Update**: `PATCH /users/u1` with `{ role: "platform_admin" }` by user `u1`.
3. **Shadow Field Injection**: `POST /users/u1` with `{ uid: "u1", ..., isSuperAdmin: true }`.
4. **Unverified Email Bypass**: Admin email with `email_verified: false` attempting admin write.
5. **Cross-User PII Read**: User `u2` attempting `GET /users/u1` or `GET /users/u1/family/f1`.
6. **Blanket Collection Scrape**: Unauthenticated or non-owner `LIST /appointments` without `patientUid == auth.uid` constraint.
7. **Doctor Self-Verification**: Applicant creating `/doctorVerifications/v1` with `{ status: "verified" }`.
8. **ID Poisoning**: Document ID > 128 chars or containing `../` or `$` (`isValidId` failure).
9. **Oversized String DoS**: `comment` or `text` > maxLength (`1000` / `600`).
10. **Cross-Account Message Injection**: User `u3` writing to `/conversations/c1/messages/m1` where `u3` is neither `patientUid` nor `doctorUid`.
11. **Fake Review Creation**: User `u1` creating `/reviews/apt_pending` where appointment status is `confirmed` (not `completed`) or belongs to `u2`.
12. **Terminal State Re-opening**: User `u1` updating `/appointments/apt_done` (`status == 'completed'`) back to `waiting`.
