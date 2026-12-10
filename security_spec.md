# Security Specification — Portafolio Público & Panel `/admin`

## 1. Data Invariants
1. **Admin-Only Writes**: Every write (`create`, `update`, `delete`) across `/portfolio/site`, `/subjects`, `/projects`, `/attachments`, `/attachments/*/chunks`, `/reflections`, `/gallery`, and `/milestones` requires `isAdmin()`: authenticated with Google (`request.auth != null`), `request.auth.token.email_verified == true`, and matching the bootstrapped admin email (`EmikapoValenzuela@gmail.com`) or a document in `/admins/{uid}`.
2. **Published-Only Public Reads (No Draft Leaks)**: Public visitors (unauthenticated or non-admin users) can ONLY read (`get` / `list`) documents where `resource.data.published == true` (plus the dedicated public config document `/portfolio/site`). Unpublished drafts remain strictly accessible only to `isAdmin()`.
3. **Master Gate Relational Integrity**:
   - An attachment in `/attachments/{attachmentId}` cannot be created unless its parent `/projects/{projectId}` exists.
   - A chunk in `/attachments/{attachmentId}/chunks/{chunkId}` cannot be created unless its parent `/attachments/{attachmentId}` exists.
4. **Strict Schema, Volumetric Bounds & Temporal Integrity**: All keys enforced via `hasAll` + `hasOnly` / `affectedKeys().hasOnly()`, every string constrained by `.size()`, arrays bounded (`<= 10` / `<= 8`), IDs validated via `isValidId()`, and server timestamps strictly matched to `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Site Tampering**: Anonymous visitor attempts to update `/portfolio/site`.
2. **Non-Admin Authenticated Write**: Signed-in user `other@gmail.com` attempts to create a subject in `/subjects/mat-1`.
3. **Email Spoofing Attack**: User with `email: "EmikapoValenzuela@gmail.com"` and `email_verified: false` attempts to write to `/projects/p1`.
4. **Draft Leak via Direct Get**: Public visitor attempts `get` on `/projects/draft1` where `published: false`.
5. **Unfiltered Public List Scraping**: Public visitor queries `/subjects` without `where('published', '==', true)`.
6. **Shadow Field Injection**: Admin attempts to create `/subjects/s1` with unexpected key `{ hiddenFlag: true }`.
7. **Orphaned Attachment**: Admin attempts to create `/attachments/a1` referencing a non-existent `projectId`.
8. **Orphaned File Chunk**: Admin attempts to create a chunk under a non-existent parent attachment ID.
9. **Immutable Timestamp Tampering**: Admin attempts to update a project altering `createdAt`.
10. **Client-Spoofed Timestamp**: Admin attempts to create a reflection with a client-provided `createdAt != request.time`.
11. **ID Poisoning**: Attempt to create a document with an invalid 200-character ID containing spaces/symbols.
12. **Privilege Escalation on `/admins`**: Non-admin or admin client attempts to write to `/admins/{uid}`.
