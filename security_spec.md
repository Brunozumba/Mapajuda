# Security Specification — MapaJuda Angola Firestore Rules

## 1. Data Invariants
1. **Default Deny:** Any path not explicitly matched is denied for all reads and writes.
2. **Zero Self-Assigned Admin / Verification:** Users creating `/users/{uid}` MUST set `uid == request.auth.uid`, `role in ['cidadao', 'ong', 'empresa', 'governo']`, `verified == false`, `suspended == false`, and `approvalStatus == 'pending_approval'`. Only a verified admin (`isAdmin()`) may set `verified: true`, `approvalStatus: 'approved'`, or grant `/admins/{uid}`.
3. **Strict PII Isolation:** Emails, phone numbers, NIF/registration codes, and physical addresses live exclusively in `/users/{userId}/private/info` and are readable/writable ONLY by `isOwner(userId)` or `isAdmin()`.
4. **Master Gate + Atomic Membership:** A user can only create `/help_groups/{groupId}/members/{uid}` if the parent `/help_groups/{groupId}` exists with `status == 'active'`, `memberId == request.auth.uid`, and the parent's `membersCount` is incremented atomically by `+1` in the same batch (`getAfter(...)`).
5. **Terminal State Locking:** `help_requests` in `'fulfilled'`, `'cancelled'`, or `'rejected'`, and `campaigns` in `'completed'`, are immutable for non-admins.
6. **Temporal & Ownership Integrity:** `createdAt == request.time` on create; `updatedAt == request.time` on create/update; `ownerId`/`donorId`/`createdAt` are immutable on update.
7. **Bounded Strings, Lists & Path IDs:** Every document ID on single-doc ops matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string has explicit `.size()` bounds, and every array (`needs`, `focusAreas`, `itemsCollecting`) is bounded (`<= 10` items) with element type verification.
8. **Secure List Queries:** Every `allow list` explicitly checks `resource.data` (e.g., `resource.data.visibility == 'public'`, `resource.data.donorId == request.auth.uid`, or `isAdmin()`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Admin Role (`users/{uid}` create):** `{ "uid": "u1", "role": "admin", "verified": true, "approvalStatus": "approved", ... }` -> MUST FAIL (`PERMISSION_DENIED`).
2. **Ghost / Shadow Field Injection (`help_requests/{id}` create):** Valid fields + `"isSuperVerified": true` -> MUST FAIL (`hasOnly` check).
3. **Owner Spoofing (`campaigns/{id}` create):** Authenticated as `u1` creating with `"ownerId": "u2"` -> MUST FAIL (`ownerId == request.auth.uid`).
4. **Cross-User PII Read (`users/victim/private/info` get):** Authenticated as `attacker` -> MUST FAIL (`isOwner || isAdmin`).
5. **Unverified Admin Email Spoof (`admins/attacker` write):** Token with `email: "brunoleonardo1008@gmail.com"` and `email_verified: false` -> MUST FAIL (`email_verified == true` check).
6. **Terminal State Bypass (`help_requests/{id}` update):** Updating a `'fulfilled'` help request back to `'approved'` as non-admin -> MUST FAIL.
7. **Immutable Field Tampering (`campaigns/{id}` update):** Changing `ownerId` or `createdAt` during an update -> MUST FAIL.
8. **Resource Poisoning / Oversized ID (`help_requests/{150-char-id}` create):** Document ID > 128 chars or containing spaces/symbols -> MUST FAIL (`isValidId`).
9. **Oversized String / Denial-of-Wallet (`help_requests/{id}` create):** `notes` string of 5000 chars (> 1200 max) -> MUST FAIL.
10. **Array Overflow (`help_groups/{id}` create):** `itemsCollecting` with 15 strings (> 10 max) -> MUST FAIL.
11. **Non-Atomic Orphan Group Member (`help_groups/{id}/members/{uid}` create):** Creating membership without incrementing parent `membersCount` in the same batch -> MUST FAIL (`getAfter` atomicity check).
12. **Blanket Donation Scraping (`donations` list):** Unscoped list query by non-admin trying to read another donor's donation -> MUST FAIL (`resource.data.donorId == request.auth.uid`).
