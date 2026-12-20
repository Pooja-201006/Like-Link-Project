# LIFE LINK Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` and its subcollections (`emergencyContacts`, `journeys`, `emergencies`) contain private user data (email, phone, medical details, live coordinates). Only the owning, email-verified user (`request.auth.uid == userId`) can read or write them.
2. **Master Gate**: Every subcollection write verifies the parent `/users/{userId}` document exists.
3. **Immutable Ownership & Timestamps**: `uid`, `userId`, `createdBy`, and `createdAt` cannot change on update. `createdAt` and `updatedAt` must equal `request.time`.
4. **Terminal State Locking**: Once a `Journey` has `status == 'completed'`, or an `EmergencyEvent` has `status in ['cancelled_false_alarm', 'resolved']`, further client updates are denied.
5. **System-Only Fields**: `RiskZone.verified` must be `false` on client create and cannot be altered by clients on update.
6. **Secure List Queries**: `/users/{userId}` collections restrict `list` to `userId == request.auth.uid && resource.data.userId == request.auth.uid`. `/riskZones` restricts `list` to `resource.data.createdBy == request.auth.uid || resource.data.verified == true`.
7. **Strict Validation Blueprints**: Every `create` uses `hasAll` + `hasOnly`; every `update` runs `isValid[Entity]()` first and restricts changed fields via `affectedKeys().hasOnly()`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Shadow field on UserProfile create**: `{ uid: "u1", name: "Alex", email: "a@b.com", phone: "555", locationConsent: true, fcmEnabled: false, isAdmin: true, createdAt: NOW, updatedAt: NOW }`
2. **Identity spoofing on UserProfile create**: Authenticated as `"u1"`, writing `/users/u2` or setting `uid: "u2"`.
3. **Unverified email write**: Authenticated as `"u1"` with `email_verified: false` creating `/users/u1`.
4. **Cross-user PII read**: Authenticated as `"u2"` reading `/users/u1` or `/users/u1/emergencyContacts/c1`.
5. **Oversized ID poisoning**: Writing `/riskZones/` + `"a".repeat(200)`.
6. **Client-forged timestamp**: Creating `/users/u1/journeys/j1` with `startedAt: Timestamp.fromMillis(1000)`.
7. **Self-verifying RiskZone on create**: `{ ..., verified: true }`.
8. **Mutating RiskZone.verified on update**: Updating an existing owned `RiskZone` to set `verified: true`.
9. **Value poisoning on Journey update**: Updating `lastRiskStatus` to `12345` or `"extreme_fake"`.
10. **Terminal state reopen on Journey**: Updating a `completed` Journey back to `status: "active"`.
11. **Terminal state reopen on EmergencyEvent**: Updating a `cancelled_false_alarm` event to `status: "active"`.
12. **Blanket list scrape on RiskZones**: Querying `/riskZones` without filtering to `createdBy == uid` or `verified == true`.
