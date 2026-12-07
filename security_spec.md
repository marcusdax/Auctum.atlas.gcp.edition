# AUCTUM · ATLAS — Firestore Security Specification

## 1. Data Invariants
1. **Master Auth & Verified Email**: Every write requires `request.auth != null` and `request.auth.token.email_verified == true`. Unauthenticated and unverified sessions are denied.
2. **PII Isolation**: `/users/{userId}` stores only non-PII display data (`uid`, `displayName`, optional `photoUrl`, `role: 'member'`, timestamps). Email, phone, and company reside strictly in `/users/{userId}/private/{docId}`, readable and writable only by `userId == request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `ownerId` / `uid` must equal `request.auth.uid` on create and remain immutable on update. `createdAt == request.time` on create; `updatedAt == request.time` on both create and update; `createdAt` is immutable on update.
4. **Path Variable Hardening**: Every document ID (`userId`, `docId`, `mapId`, `noteId`, `workspaceId`) on single-document operations must match `^[a-zA-Z0-9_\-]+$` with length <= 128.
5. **Terminal State Locking**: Once a `FieldNote` transitions to `status == 'archived'`, any further updates are rejected.
6. **Strict Schema & No Shadow Fields**: Every create enforces exact `hasAll` and `hasOnly` keys; every update enforces `affectedKeys().hasOnly(...)` per action alongside `isValid*(incoming())`.
7. **Bounded Arrays**: `SavedStormMap.activeLayers` is bounded to `size() >= 1 && size() <= 5` and validated element type (`[0] is string`) + static allowlist (`hasOnly(['stormSeverity', 'precipitation', 'windSpeeds'])`).
8. **Enforced Query Boundaries**: No `allow list` rule delegates filtering to the client; every `allow list` validates `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating `/fieldNotes/note_1` with `auth: null`.
2. **Unverified Email Write**: Creating `/fieldNotes/note_1` with `email_verified: false`.
3. **Identity Spoofing on Create**: User `alice` creates `/fieldNotes/note_2` with `ownerId: "bob"`.
4. **Self-Assigned Admin Privilege**: User `alice` creates `/users/alice` with `role: "admin"`.
5. **Shadow / Ghost Field Injection**: Creating `/savedMaps/map_1` with an extra `isVerified: true` field.
6. **Cross-Tenant PII Read**: User `bob` reads `/users/alice/private/profile`.
7. **Client Timestamp Forgery**: Creating `/savedMaps/map_2` with `createdAt` set to a client-supplied timestamp in the past instead of `request.time`.
8. **Immutable Owner Mutation**: User `alice` updates `/fieldNotes/note_1` attempting to reassign `ownerId` to `"bob"`.
9. **Terminal State Bypass**: User `alice` updates an already `archived` `/fieldNotes/note_1` back to `status: "open"`.
10. **ID Poisoning**: Creating `/savedMaps/../../admin` or a 300-char document ID.
11. **Unbounded Array / Payload Exhaustion**: Creating `/savedMaps/map_3` with 20 elements in `activeLayers` or a 10KB `title`.
12. **Blanket List Query Scraping**: User `alice` runs `list` on `/fieldNotes` without scoping to `ownerId == request.auth.uid`, or runs `list` on `/users`.
