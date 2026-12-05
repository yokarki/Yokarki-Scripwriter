# Security Specification (Phase 0)

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be read, created, or updated by `request.auth.uid == userId` with a verified email (`request.auth.token.email_verified == true`), and `ownerId` must remain immutable.
2. A `ScriptProject` at `/users/{userId}/scripts/{scriptId}` cannot exist without a parent `UserProfile` belonging to `request.auth.uid`, and `ownerId` must equal `userId` and `request.auth.uid` and remain immutable.
3. A `ScriptVersion` at `/users/{userId}/scripts/{scriptId}/versions/{versionId}` cannot exist without a parent `ScriptProject` owned by `request.auth.uid` (verified via `getAfter` for atomic batch creation of script + v1), and `scriptId` / `ownerId` must match the path and authenticated user.
4. `ScriptVersion` documents are immutable snapshots once created (only `create`, `get`, `list`, `delete` by owner; updates are forbidden so version history cannot be silently altered).
5. All `createdAt` and `updatedAt` timestamps must match `request.time`.
6. Every document ID (`userId`, `scriptId`, `versionId`) must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: `request.auth == null` reading `/users/u1/scripts/s1`.
2. **Unverified email write**: `request.auth.token.email_verified == false` creating `/users/u1`.
3. **Cross-user impersonation**: User `u2` creating `/users/u1/scripts/s1` with `ownerId: "u2"`.
4. **OwnerId spoofing**: User `u1` creating `/users/u1/scripts/s1` with `ownerId: "u2"`.
5. **Shadow field injection on UserProfile**: Creating `/users/u1` with extra key `isAdmin: true`.
6. **Shadow field injection on ScriptProject**: Updating `/users/u1/scripts/s1` with extra key `quotaBypass: true`.
7. **OwnerId mutation on update**: Updating `/users/u1/scripts/s1` changing `ownerId`.
8. **CreatedAt tampering**: Creating `/users/u1/scripts/s1` with client-forged `createdAt` != `request.time`.
9. **ID poisoning**: Creating `/users/u1/scripts/invalid..id/versions/v1`.
10. **Unbounded array poisoning**: Creating `ScriptVersion` with `beats` array of 50 elements or non-map element `[123]`.
11. **Payload bloat / Denial of Wallet**: Creating `ScriptProject` with 100KB `topic` string (`> 2000` chars).
12. **Mutating immutable version snapshot**: Attempting `update` on `/users/u1/scripts/s1/versions/v1`.
