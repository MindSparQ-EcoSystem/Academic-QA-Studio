# Security Specification — Firestore Security Rules

## 1. Data Invariants
- Every document in `/userWorkspaces/{userId}` can ONLY be read, created, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
- Every document in `/researchNotes/{noteId}` belongs strictly to `data.ownerId == request.auth.uid`. List queries MUST evaluate `resource.data.ownerId == request.auth.uid`.
- No unauthenticated or unverified (`email_verified != true`) writes are allowed.
- `ownerId` and `createdAt` are immutable after creation; timestamps MUST equal `request.time`.
- All strings enforce explicit `.size()` boundaries; all document IDs enforce `^[a-zA-Z0-9_\-]+$` (max 128 chars).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read of `/userWorkspaces/alice` -> DENIED
2. Cross-user read of `/userWorkspaces/bob` by `alice` -> DENIED
3. Shadow field injection (`isAdmin: true`) on `create` of `/userWorkspaces/alice` -> DENIED
4. Unverified email write (`email_verified: false`) on `/researchNotes/note1` -> DENIED
5. Identity spoofing (`ownerId: "bob"`) by `alice` on `create` -> DENIED
6. Path ID poisoning (`/researchNotes/invalid$id!with%badchars`) -> DENIED
7. Resource exhaustion (`content` > 5000 chars) on `/researchNotes/note1` -> DENIED
8. Client timestamp forgery (`createdAt` != `request.time`) -> DENIED
9. Immutable field mutation (`ownerId` or `createdAt` changed during update) -> DENIED
10. Invalid enum value (`preferredLanguage: "fr"` or `category: "hacked"`) -> DENIED
11. Unscoped list query on `/researchNotes` reading another user's notes -> DENIED
12. Ghost field injection during update (`affectedKeys` outside allowlist) -> DENIED
