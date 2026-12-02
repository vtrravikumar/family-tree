# Security Baseline

## Core controls

- Validate Google identity tokens on the server.
- Use secure, HttpOnly, SameSite cookies for application sessions.
- Protect state-changing cookie-authenticated requests against CSRF.
- Enforce family membership and role checks on every API route.
- Never rely on frontend-hidden controls for authorization.
- Keep D1 and R2 bindings environment-specific.
- Keep secrets out of source control; use Cloudflare secrets.
- Validate and constrain uploaded file type, size and ownership.
- Use opaque, high-entropy invitation and share tokens; store hashes where practical.
- Rate-limit authentication, invitation and public-link endpoints.
- Record security-relevant events in audit logs.
- Require Owner/Admin authorization for invitation listing and revocation; acceptance must consume each invitation at most once under concurrent requests.
- Apply fixed-window limits to Google sign-in and invitation create/accept operations. Key counters by a scoped hash of the Cloudflare client IP and, for invitation operations, the authenticated user; do not store raw IP addresses in rate-limit records.
- Current limits: Google sign-in 20 attempts per IP per 15 minutes; invitation creation 20 per IP and 10 per account per hour; invitation acceptance 30 per IP and 20 per account per hour. Tune these against real development traffic before production.
- Apply least privilege to deployment credentials.
- Keep development and production environments, databases and secrets separate.
- Back up and validate existing family data before production migration.

## Google registration and family access

- Registration is open to anyone who successfully authenticates with a verified Google identity. The owner explicitly confirmed this policy on 2026-11-30.
- Creating a Vansvriksh account does not grant access to any family. Family data and actions remain protected by family membership and role checks on every API route.
- Participation in a family such as Komal Family or Raman Family requires a valid invitation to that specific family. Invitation matching is case-insensitive and checks `status='pending'` and `expires_at` against server time; expired, revoked and accepted invitations cannot be used again.
- Invitees must sign in with the Google email address to which the invitation was sent, then accept through the normal invitation flow.
- Keep family membership and authorization checks mandatory regardless of whether the account was self-registered or created after an invitation. Do not treat Google registration, account existence or possession of a different family's membership as authorization for another family.

## Role and permission boundaries

Family-level roles are Owner, Admin, Editor and Viewer. Platform Super Admin is a separate platform-level authority and must not be confused with a family role.

### Permission matrix

| Operation | Platform Super Admin | Owner | Admin | Editor | Viewer |
| --- | --- | --- | --- | --- | --- |
| Read family people and relationships | Viewer access to the shared fictional sample only; private-family access requires an audited platform path or ordinary membership | Yes | Yes | Yes | Yes |
| Create people and edit living profiles | No family-role permission | Yes | Yes | Yes | No |
| Add or edit relationships | No family-role permission | Yes | Yes | Yes | No |
| Delete people, mark deceased, or restore profiles | No family-role permission | Yes | Yes | No | No |
| View family member roster and identity claims | No family-role permission | Yes | Yes | Yes (own claims only) | Yes (own claims only) |
| Create, list, revoke invitations | No family-role permission | Yes | Yes, but cannot invite another Admin | No | No |
| Accept an invitation | Role-independent | Role-independent | Role-independent | Role-independent | Role-independent |
| Change or remove family members | No family-role permission | Yes; cannot assign Owner through this route | Yes, except cannot grant, change, or remove another Admin | No | No |
| Request an identity claim | No family-role permission | Yes; may claim directly | Yes; claim requires Owner/Admin review | Yes; claim requires Owner/Admin review | Yes; claim requires Owner/Admin review |
| Review claims or unlink an identity | No family-role permission | Yes | Yes | No | No |
| Import family records | Only through the reason-gated, audited platform path | Yes | Yes | No | No |
| Export family data | Reason-gated, audited platform JSON export | Built-in workbook export is available in the family UI | Built-in workbook export is available in the family UI | No export of private family data; the fictional shared sample may be exported | No export of private family data; the fictional shared sample may be exported |
| Delete a family | No family-role permission | Yes, with explicit confirmation | No | No | No |
| Platform overview, user/family summaries, and platform audit logs | Yes | No | No | No | No |
| Reason-gated support access to one family's data | Yes, with a reason and platform audit event | No | No | No | No |

The matrix describes server-side application permissions. Hiding workbook export controls for Editors and Viewers is a usability boundary, not a way to prevent copying data they can read through private-family API routes. The canonical sample contains only fictional data and is the sole export exception for viewers. Super Admin access does not grant ordinary family membership or bypass the reason and audit requirements on support and platform export paths.

The canonical sample is platform-managed with a non-login system owner. Every beta-authorized signed-in user receives an ordinary Viewer membership unless they previously removed it. The API hides the sample's membership roster and rejects family-scoped writes against it regardless of role. Removing the sample records a per-user dismissal and removes only that user's membership; it never deletes the shared fixture.

Invitation acceptance is not granted by an existing family role: any signed-in Google account may accept if it matches the invitee email, the invitation is pending and unexpired, and that account is not already a family member.

### Import/export

Only the following may import or export family data:
- The Owner of the target family.
- An Admin of the target family.
- Platform Super Admin, using an explicitly authorized platform-level capability.

Editors and Viewers must be denied. Authorization must be checked server-side on every relevant operation, including import/export preview, validation, commit, download and alternate endpoints. A user must not bypass family scoping by changing a family ID or calling an endpoint directly. Platform Super Admin actions should be audited.

Browser-side workbook export controls are supplementary only. The Platform Super Admin JSON export API requires a reason, rechecks platform authority, scopes the export to one family and writes a platform audit event before returning the data. Family members can read family records through the API, so the UI restriction cannot prevent an authorized Editor or Viewer from manually copying data; stricter export prevention requires changing the product's read-access model.

### Identity claims

- A signed-in account may request association with an existing person record in a family.
- A pending claim grants no additional access or editing permissions.
- Only the Family Owner or a family Admin may approve or reject a claim.
- The Family Owner may directly claim any person in their family without a separate approval.
- Editors and Viewers cannot approve claims.
- Enforce one account-to-person association per family and one account per person per family. Any exception must use an explicitly authorized reassignment process.
- Claiming identity does not transfer family ownership or alter the claimant's existing family role.
- Approval, rejection, direct claim, unlink and reassignment must be audited.
- Display the Google avatar as a separate overlay; never overwrite the person's historical family portrait.
- Verify authorization and uniqueness in the API/database transaction, not only in the UI.

## Public frontend data boundary

- Never embed real family records, named-person datasets, compressed family exports or private family relationships in frontend source, public assets or built bundles.
- Use the authenticated, family-scoped workbook import for user-supplied family data. Demo/test fixtures must be synthetic and contain no real personal data.
- The web build runs a structural guard over built assets; frontend tests also scan source and public assets for embedded record payloads. A passing guard is a safeguard, not a substitute for reviewing new data fixtures and assets.

## Deceased-profile immutability

The domain service and API must reject all ordinary profile update/delete operations when life_status is deceased, regardless of caller role. The status transition itself must be an explicit owner/admin operation, confirmed and audited. Relationship operations are separate and must not be blocked solely because a linked person is deceased.

## Privacy

Family workspaces are private by default. Public/read-only sharing is outside focused production v1 scope. If introduced later, it must be explicitly enabled, scoped and revocable. Avoid exposing living persons' sensitive information in public previews, exports or metadata.

### Session, invitation and audit-log retention

The following lifecycle policy was explicitly approved by the owner on 2026-12-02 and applies to both family and platform audit records:

- **Sessions:** Sessions expire after seven days. The browser receives a random opaque token in an HttpOnly, Secure, SameSite=Lax cookie; D1 stores its SHA-256 hash. Logout revokes the current session. Expired session rows are retained after expiry; expiry prevents their use and is distinct from physical row deletion. There is no self-service revoke-all-sessions flow.
- **Invitations:** Invitations expire after seven days, store only a hash of the invitation code, and are consumed once or revoked by an Owner/Admin. Expired and revoked invitation rows are retained; expiry/revocation prevents acceptance and is distinct from physical row deletion.
- **Audit records:** Family and platform audit records in the D1 application audit log have a 90-day retention period. The scheduled cleanup handler performs retention cleanup. The production scheduled handler completed successfully on 2026-11-30 at 02:17:41 UTC (07:47:41 IST); that invocation export confirms outcome `ok` but does not report deleted-row counts. The platform audit screen's 200-row display limit does not limit stored records.
- **Backups:** Encrypted production D1 backups are retained in the private R2 backup bucket under lifecycle policies: weekly backups for 56 days, monthly backups for 365 days and pre-migration backups for 365 days. R2 lifecycle expiry is asynchronous; configured retention is a target, not a promise of deletion at an exact timestamp. Backup retention is separate from live D1 row retention.
- **Account deletion:** There is no self-service account-deletion endpoint. Requests are manually reviewed by the owner at `vtr.ravikumar@gmail.com`; the owner verifies the requester and reviews family ownership and continuity before taking action. Account deletion and family deletion are separate operations. No immediate-deletion guarantee is made.
- **Rate-limit counters:** Counters are cleaned during requests after their window is stale; this is separate from application-data and audit-log retention.

Retaining expired session and invitation rows is an intentional operational decision; it does not extend their validity. The 90-day audit retention applies to both family and platform audit records.

## Production migration safety

- Keep the development environment intact as a fallback during production migration.
- Take and verify backups before migration.
- Preserve family IDs, person IDs, relationship IDs, family ownership, memberships and roles wherever the migration strategy permits.
- Validate row counts, foreign-key/relationship integrity, role assignments and representative family-tree renderings after migration.
- Do not cut over until reconciliation passes and a rollback path is documented.
- Never run destructive migration or production data mutation without explicit approval.

## Testing

Add negative tests for:
- Cross-family access and forged family/person IDs.
- Role escalation and every unauthorized role/action combination.
- Editor and Viewer attempts to import/export, including direct API calls and preview/commit/download paths.
- Platform Super Admin authorization boundaries and audit events.
- Identity claim approval by Editor/Viewer, self-approval, duplicate claims, race conditions and unauthorized reassignment.
- Pending claims granting no additional permissions.
- Expired/revoked invitations.
- Attempts to edit deceased profiles directly through the API.
- Production migration preserving people, relationships, memberships, roles and ownership.
