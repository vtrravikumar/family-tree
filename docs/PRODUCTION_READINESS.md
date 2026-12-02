# Production Readiness

Vansvriksh production web and API are deployed for controlled friends-and-family verification. This checklist tracks the remaining evidence required before a formal v1.0 release; deployment alone is not release approval.

## Current state

Status checked 2026-12-02 after PR #215 merged to `main`: the production Pages deployment is active, and the Worker-only deployment completed successfully in run 46930539856 with no pending D1 migrations and a passing production health check. No D1 writes or migrations were performed.

- Google sign-in, family membership, Owner/Admin/Editor/Viewer roles, identity claims and platform Super Admin are implemented.
- Production API is deployed at `https://api.vansvriksh.vtrrk.in`, bound to the separate `vansvriksh-production` D1 database. The owner verified the health response reports `environment: production` and `database: connected`.
- Production web is deployed as the separate Cloudflare Pages project `vansvriksh-web-production`; `vansvriksh.vtrrk.in` is attached to it. The Pages production branch is `production`, and the build uses the production API URL. Google sign-in and the shared sample family were confirmed by the owner.
- Development remains separate: `dev.vansvriksh.vtrrk.in` uses the dev Pages project and `api-dev.vansvriksh.vtrrk.in` uses the dev Worker/database.
- The 2026-12-02 read-only Wrangler inventory confirmed all production D1 migrations, `0001`–`0015`, are applied. The shared fictional sample is available there. On 2026-11-23, Wrangler returned a current Time Travel bookmark for production D1. The owner confirmed the account is on Workers Free, which provides 7-day D1 Time Travel retention. A separate APAC scratch D1 restore drill successfully restored a test row from `after-restore` to `before-restore`; production data was untouched, and the temporary database was deleted after verification. The owner has confirmed family creation and workbook export/import work in production. The owner has also completed a development-to-production family transfer and confirmed that the imported family works as desired.
- PR #46 made the preview banner follow the configured API host and deployed successfully to production. PR #47 was merged to `main`.
- M3.3 was merged in PR #41. The Worker unit suite has since grown beyond the original 54-test baseline and now covers the principal role boundaries, invitation state transitions, identity-claim races, write-time authorization, relationship integrity, import validation and platform-admin paths. PRs #59–#70 and #73 are merged to `main`; PR #50's cross-family relationship/member-ID regressions remain part of the test evidence. The owner confirmed functional role and invitation flows. Exhaustive live sensitive-route authorization, broader cross-family tampering and identity-claim edge-case acceptance remain separate readiness items. PR #54 is merged to `main` and adds GitHub validation for production-branch changes; confirm the workflow exists on `production` for PRs targeting that branch.
- A read-only development D1 inventory on 2026-11-22 found three private family records; two share the same display name. Any future migration must identify families by stable ID and verify owner/membership, not rely on names alone.
- Initial friends-and-family beta data plan: start with a clean production D1 database and leave development data in development. Users can export a selected family from development and import it into a private production family. No bulk development-to-production migration is planned.
- Historical checklist count: 15 of 27 (56%), recorded before the recent backup, monitoring, edge-security and privacy-policy closures. It is stale and must not be used as the current readiness score. A reconciled denominator and score will be published after the remaining documentation milestones are reviewed.
- Production web and API are live for controlled verification. A formal `v1.0` release is not yet approved or tagged. Deeper authorization and identity-claim edge-case checks, import/export reconciliation, rollback/release documentation and formal v1.0 approval remain tracked separately. Backup/recovery, monitoring, production edge checks and the approved privacy/lifecycle policy have recorded completion evidence in the beta tracker. The owner-confirmed role and invitation flows are recorded as tested.
- PR #49 was merged to `production` as commit `61fcb1b`. It adds a branch-specific build guard requiring an HTTPS `VITE_API_URL` and rejecting the development API host. GitHub typecheck, tests and build passed, and the owner confirmed the Cloudflare Pages production deployment is green.
- PR #51 makes family creation available to accounts viewing only the shared sample while preserving the sample's read-only role. PR #53 preserves biographies through workbook export/import and adds API regression coverage. Both merged to `production`; the owner has confirmed family creation and workbook export/import work in production. The owner has since confirmed a selected development-family transfer into production works as desired. The earlier PR #52 was closed as superseded.

## Portrait feature production release candidate — 2026-11-26 (historical reference)

The migration and deployment status below records the 2026-11-26 candidate and is superseded by the 2026-12-02 production inventory confirming migrations `0001`–`0015` applied. The current v1.0 readiness checklist below is authoritative; the historical portrait acceptance findings remain useful context.

PR #134 is the release candidate for private person portraits and the associated family-tree/profile UI integration.

- A full `production...main` comparison found 22 commits ahead on `main` and two production-only merge commits (PRs #116 and #120). The reverse comparison has no production-only file changes. The actual content delta is 16 files covering portrait storage/API, UI integration, production environment configuration, CI/deployment safeguards and related documentation. Earlier beta-readiness and Viewer-only work is already represented in the production tree; no separate replay of unrelated development features is required.
- Development R2 bucket `vansvriksh-person-photos-dev` and production R2 bucket `vansvriksh-person-photos-production` both exist. Production bucket creation was observed by Wrangler on 2026-11-26 at 07:44:40 UTC.
- Production Wrangler 4.168.0 dry-run resolves the production Worker, `vansvriksh-production` D1 and `vansvriksh-person-photos-production` R2 binding.
- Production R2 privacy inspection passed: public `r2.dev` access is disabled and no custom domain is connected (PR validation run #45780620686).
- At the time of this 2026-11-26 review, read-only production D1 inventory reported two pending portrait migrations, `0011_person_portraits.sql` and `0012_person_photo_cleanup.sql`; both and subsequent migrations were later confirmed applied by the 2026-12-02 inventory.
- PR validation run #45780700838 passed typecheck, tests, build, production Worker dry-run, bucket existence and privacy checks.
- Development Worker deployment completed with the separate dev D1/R2 bindings. The development API fallback hostname was corrected to `api-dev.vansvriksh.vtrrk.in` in App, FamilyTree and PersonPhotoManager.
- A guarded manual production Worker workflow is prepared. It requires explicit `DEPLOY-PORTRAITS` authorization, checks that only migrations 0011 and 0012 are pending, applies those migrations, deploys the production Worker and verifies production API health.
- **Historical outstanding items:** production D1 migration and Worker deployment, frontend promotion, and authenticated production acceptance of upload/read/replace/delete, Viewer denial and deceased-profile immutability. The migration baseline has since advanced; treat current acceptance gaps as covered by the checklist below.
- This portrait release is separate from the Friends & Family beta score above. The production backup automation is complete; the portrait release acceptance items remain outstanding.

## Release stages

The production URL and API are live. The detailed checkboxes below contain historical items and must be reconciled against the latest beta tracker and dated evidence sections before a new production-readiness score is published. The last recorded 15/27 count is stale.

### Before Friends & Family beta

- Remove the production build's development API fallback and make missing production configuration fail closed. The branch-specific guard is merged in PR #49, and the owner confirmed the Cloudflare Pages production deployment is green. The source fallback remains for development and preview builds.
- [x] Protect data: Workers Free D1 Time Travel retention is 7 days; a disposable APAC D1 restore rehearsal passed, and the scratch database was deleted.
- [x] Owner-confirmed role and invitation flows have been tested successfully.
- Run deeper positive and negative authorization checks for every sensitive route, identity claims and cross-family data isolation.
- [x] Confirm family creation and workbook export/import are usable in production.
- [x] Owner-confirmed selected-family development-to-production transfer: people, biographies, relationships, memberships/roles and rendered family tree work as desired.
- Verify CORS, cookies, TLS, security headers and safe logging; enable basic actionable alerts.
- [x] Approve and document privacy/session/invitation/audit retention and support contact. Owner approved seven-day session/invitation expiry, retention of expired session/invitation rows, 90-day retention for both family and platform audit records, manual owner-reviewed account deletion, and encrypted backup retention. See [SECURITY.md](SECURITY.md) and [BETA_PARTICIPANT_NOTES.md](BETA_PARTICIPANT_NOTES.md). Rollback documentation is tracked separately.

### During Friends & Family beta

- Invite a small, known group; keep production and development data separate.
- Ask users to exercise the sample and selected-family import/export flows; do not bulk-copy development data.
- Monitor failures and feedback, prioritize data-loss, privacy and access-control issues, and tune rate limits from observed traffic.

### Before full v1.0 production readiness

- Finish extended authorization, identity-claim race/uniqueness, audit coverage and role-matrix testing.
- [x] Approve and document account/session lifecycle and retention policy. Physical deletion of expired session/invitation rows and self-service account-wide revocation are not part of the approved policy or current feature set.
- Finish import preview, validation, duplicate handling and historical date edge-case work.
- [x] Monitoring/alerts, encrypted backup/recovery and privacy retention decisions have completion evidence in the beta tracker. Release notes, owner review of the rollback runbook, any approved rollback rehearsal, and formal v1.0 approval remain open.

## Remaining beta and v1.0 readiness

### Product and authorization

- [x] Implement and deploy the shared fictional sample family to development with Viewer-only access, server-enforced read-only behavior, personal remove/dismissal, and export/import into a private family. The same fictional sample is now available in the clean production database through migration 0010.
- [x] Owner-confirmed functional role and invitation flows have been tested successfully.
- [ ] Complete exhaustive Owner/Admin/Editor/Viewer authorization tests for every sensitive API route. The current Worker unit suite covers principal route boundaries and write-time guards, including cross-family relationship/member-ID tampering regressions; local mocks do not exercise every route against the intended beta environment.
- [ ] Verify remaining security edge cases against the intended beta environment: family/person/relationship/invitation/claim ID tampering, pending identity-claim requester visibility and self-review denial, invitation email mismatch, expiry/revocation and single-use acceptance. Local unit and D1 integration tests now cover important race and rollback cases, but are not live acceptance.
- [x] Implement Platform Super Admin import/export APIs that require a reason, target one family, and record a platform audit event. The Super Admin download format is JSON; no import preview or validation stage exists yet.
- [x] Require explicit `SUPER_ADMIN_EMAIL` configuration before bootstrapping the platform role; configure it separately in each intended environment.
- [x] Provide an audited, server-authorized Platform Super Admin family export. Hiding the browser workbook export button for Editor/Viewer is a usability guard because all family members can read family data through the API.
- [x] Add fixed-window rate limits for Google sign-in and invitation creation/acceptance. Review thresholds against development traffic before production.
- [x] Approve and document invitation, account deletion, session expiry, privacy retention and audit-log retention policies. Owner-approved policy: seven-day session and invitation expiry; expired session/invitation rows retained but unusable; 90-day retention for both family and platform audit records; manual owner-reviewed account deletion; encrypted backup retention weekly 56 days and monthly/pre-migration 365 days. There is no self-service account-deletion or revoke-all-sessions feature; see [SECURITY.md](SECURITY.md).
- [x] Confirm API errors and operational logs never expose session tokens, invitation codes or family data unnecessarily. PR #215 deployed structured request-ID logging; its regression test verifies that exception details are not logged. The production Worker deployment completed in run 46930539856 and the health check passed. Existing sampled platform invocation-log review remains recorded in Control 15 of the beta tracker.

### Operations and environments

- [x] Complete and verify the production Wrangler environment.
- [x] Deploy and verify the separate production Pages project `vansvriksh-web-production`; attach `vansvriksh.vtrrk.in` to it while keeping the dev hostname on the dev project. Production Worker `family-tree-api-production` uses the separate production D1, `APP_ENV=production`, configured Super Admin identity and production origin; `api.vansvriksh.vtrrk.in` is active and its health response reports the production environment and connected database.
- [x] Remove development-only configuration and credentials from every production deployment path; verify that missing production configuration fails closed. PR #49 adds the production build guard, and the owner confirmed the production Pages deployment is green. The development fallback remains available for development and preview builds.
- [x] Set and verify `VITE_API_URL` separately for development and production Pages deployments: development uses `https://api-dev.vansvriksh.vtrrk.in`; production uses `https://api.vansvriksh.vtrrk.in`. The owner confirmed successful production Google sign-in.
- [x] Verify production origin allowlist, cookie behavior, TLS, security headers, CORS preflight and health monitoring. PR #107 workflow run 45601381941 verified TLS, production health/D1, no-store/nosniff headers, credentialed CORS allow/deny behavior; source review confirms secure cookie attributes. The 2026-12-02 Worker deployment health check also passed.
- [x] Approve and operationalize production D1 backup frequency, destination, retention and access controls. PR #209 deployed the guarded encrypted D1-to-R2 backup workflow to `main`; the dedicated private bucket `vansvriksh-d1-backups-production` was provisioned with lifecycle retention, and the first weekly production SQL export was encrypted with age, uploaded with its manifest, read back and checksum-verified in GitHub Actions run #3 on 2026-12-02. The workflow also removed its temporary plaintext export.
- [x] Complete the disposable D1 restore rehearsal for that independent encrypted SQL export: the owner confirmed successful local download/decryption with the offline age identity, plaintext verification, import into a scratch D1 database, and successful recovery validation. Production data was not restored or modified. The scratch database was used only for the rehearsal; production restore remains out of scope and requires separate explicit approval.
- [x] Add actionable error reporting and operational alerts without logging personal data or credentials. PR #215 deployed sanitized request-ID error events and the regression test excludes exception details; alert delivery is evidenced in Control 16 of the beta tracker. Production deployment run 46930539856 and health verification passed.

### Data migration and launch

- [x] Choose a clean production database for the initial beta; keep development data in development and support user-selected transfer through family export/import.
- [x] Apply and verify production migrations `0001`–`0015`; read-only Wrangler inventories recorded all migrations applied on 2026-12-02.
- [x] Verify production schema constraints and indexes against migrations `0001`–`0015`. The 2026-12-02 read-only production `sqlite_schema` review found all 22 expected application tables and 24 named indexes; inspected definitions matched the migration set, and `PRAGMA foreign_key_check` returned no rows. Cloudflare returned `SQLITE_AUTH` for remote `PRAGMA integrity_check`; the portable backup passed local SQLite integrity validation.
- [x] Verify production D1 recovery readiness: a current production Time Travel bookmark was returned, and a disposable APAC D1 restore rehearsal recovered the probe row from `after-restore` to `before-restore`. No live production restore was run.
- [x] Verify a development family can be exported and imported into a fresh production family with people, biographies, relationships, memberships/roles and tree behavior intact; the owner completed this transfer and confirmed it works as desired.
- [ ] Reconcile the sample and test import in production for record counts, foreign keys, memberships, roles, relationship integrity and representative tree renderings. The 2026-12-02 read-only audit found no foreign-key, relationship-endpoint, ownership, identity, family-bridge or ancestry-cycle anomalies. Counts were 127 persons and 253 relationships versus 120 and 246 in the backup rehearsal; aggregate events since that backup show eight person and relationship creations and one person deletion whose cascade explains the net +7/+7. Role totals were owner 3, admin 1, editor 1 and viewer 7. Complete representative tree-rendering review before closing.
- [ ] Run end-to-end acceptance with the three intended test users and their assigned roles.
- [x] PR #54 was merged to `main` on 2026-11-23 and the owner confirmed its Cloudflare Pages deployment. For subsequent security/documentation work, PRs #59–#70 and #73–#76 have merged to `main`; PRs #75 and #76 each passed validation and applicable Workers/Pages checks (the development deployment workflow was skipped by configuration). This evidence is not a substitute for the production-branch workflow check or live beta acceptance.
- [ ] Complete and publish the v1.0 release notes.
- [x] Document the production application rollback and incident response plan in [PRODUCTION_ROLLBACK.md](PRODUCTION_ROLLBACK.md). The runbook distinguishes Pages/Worker application rollback from D1 data recovery and requires explicit approval for either destructive data operation. A live rollback rehearsal remains unperformed and is not claimed.
- [ ] Obtain explicit approval for a formal v1.0 release.

## Release gate

The production service is live for controlled verification. A formal v1.0 release remains blocked until the remaining required items above have evidence, the migration and restore rehearsal succeed, release notes and rollback guidance are complete, and the owner explicitly approves the release.


## Friends & Family beta update — 2026-11-25

The separate evidence-based beta tracker records 65.0/100 as of 2026-11-25. This is not the same denominator as the last recorded 15/27 production-readiness action count above; neither score by itself authorizes a release.

- PRs #59–#70 and #73 are merged to `main`. They cover identity-claim review/unlink/create, member roster and role authorization, invitation creation/revocation, person profile/lifecycle/create, relationship mutations, family deletion and transactional workbook import.
- These merged changes include local-D1 integration tests for key write paths, race handling, uniqueness constraints and import rollback. PR #68 applies prevalidated people, relationships and audit records in one authorized D1 batch. Passing CI and local D1 tests establish repository evidence, not production promotion or live role-matrix acceptance.
- PR #58 added `docs/BACKUP_RECOVERY.md`. Backup destination, schedule, retention and access controls were subsequently approved and implemented through PR #209; the first encrypted export and disposable restore rehearsal are recorded below.
- PR #71 (route-authorization findings), #72 (beta acceptance checklist), #75 (beta readiness evidence refresh) and #76 (route authorization audit refresh) are merged to `main`.
- The refreshed route audit inventories current Worker routes and test evidence. It keeps exhaustive live role/family-isolation tests, deployed import/export reconciliation, edge-security evidence, monitoring/alerts, privacy/retention, support/rollback and explicit go/no-go outstanding.

- PR #86 records live development Viewer API acceptance: identity capability flags, member-roster denial and invitation-list denial. PR #87 records live development Editor API acceptance: member roster access, invitation-list/create denial, people/relationship reads, person create/update and relationship create/delete, followed by cleanup to the original record counts. These are scoped development checks, not production acceptance or a complete role matrix.
- Additional development cross-family checks returned 404 for a foreign-family person ID and relationship ID when substituted into the other family's mutation routes. Invitation-ID live isolation was explicitly deferred; do not mark it as passed. Automated member-ID substitution coverage and identity-claim self-review tests remain repository evidence, not live acceptance.

- On 2026-11-25, the owner completed development UI smoke checks for Owner, Admin, Editor and Viewer: Owner member/invitation management, Admin roster/invitation access with protected Owner/self controls, Editor role transition/access, and Viewer read-only viewing. This is development-only UI evidence; it does not close the direct API authorization matrix or production acceptance items. The detailed evidence and limitations are recorded in `docs/BETA_ACCEPTANCE_CHECKLIST.md` and `docs/BETA_READINESS_TRACKER.md`.

No production deployment, production D1 export/restore/migration, secrets change or production-branch update was performed as part of these documentation changes. Production promotion and opening the beta require separate explicit owner approval.


## Production D1 backup status — 2026-12-02

The production D1 backup automation is implemented and operational. PR #209 is merged to `main` (merge commit `908cf62058e79f5208502efdb37c2c841deb8498`). The workflow is production-only and requires explicit confirmation phrases for provisioning and manual backup operations.

- Dedicated private R2 bucket: `vansvriksh-d1-backups-production`; public access was verified disabled and no custom domain was configured during provisioning.
- Lifecycle retention configured by the provisioning workflow: weekly backups 56 days, monthly backups 365 days, and pre-migration backups 365 days.
- Separate Cloudflare credentials are configured for one-time provisioning and recurring backup operations. The recurring token has D1 Edit and Workers R2 Storage Read/Edit permissions; the provision token remains separate.
- Age public recipient is stored as the GitHub Actions variable `BACKUP_AGE_RECIPIENT`; the owner retains the private identity in two secure copies outside GitHub.
- First weekly production export succeeded in workflow run #3 on 2026-12-02. The SQL export was age-encrypted, the encrypted object and JSON manifest were uploaded, both were read back and checksum-verified, and the runner's plaintext export was removed.
- The scheduled weekly workflow is configured for Sunday 02:45 UTC (08:15 IST). The first successful backup was manually triggered; continue observing scheduled runs as routine operations.
- **Superseded by the recovery validation section below:** the owner subsequently confirmed successful local decryption and disposable-D1 import/validation. No production restore has been attempted or authorized.

The backup-generation, storage and disposable restore rehearsal are complete; Control 14 is closed as recorded below. The previously recorded 15/27 production-readiness action count has not been recalculated in this update; this evidence update does not imply formal v1.0 approval.


## Production D1 backup and recovery validation — 2026-12-02

The owner confirmed that the local recovery rehearsal completed successfully after the first encrypted production D1 backup was stored in R2. The owner reports that the encrypted backup was downloaded and decrypted locally using the offline age identity, and that the SQL was imported into a disposable D1 database and validated successfully. Production D1 was not used as a restore target and was not modified by this rehearsal.

Control 14 backup/recovery evidence is now complete: the production backup workflow, private R2 storage, lifecycle retention, age encryption, first successful weekly export, read-back checksum verification, local decryption and disposable D1 restore have all been completed. Retain the offline age private identity securely and periodically test recovery; any production restore remains a separate operation requiring explicit approval.


## Privacy and data lifecycle policy — 2026-12-02

The owner confirmed the remaining retention choices on 2026-12-02. The 90-day D1 application audit retention applies to both family and platform audit records. Expired session rows and expired/revoked invitation rows are retained for operational purposes, while seven-day expiry/revocation continues to make them unusable. Account deletion remains a manual, owner-reviewed process; no self-service account-deletion or revoke-all-sessions feature is claimed. Encrypted production D1 backups use private R2 lifecycle retention (weekly 56 days; monthly and pre-migration 365 days), and the owner has completed a local decryption and disposable-D1 recovery rehearsal. These are policy/documentation updates; they do not perform a production data deletion, restore or schema change.


## Production rollback runbook — 2026-12-02

Added [PRODUCTION_ROLLBACK.md](PRODUCTION_ROLLBACK.md). It records production Pages, Worker, D1 and R2 resources; incident severity/notification; the owner-approved operator boundary; coordinated frontend/API rollback; post-rollback smoke checks; and the separate approval path for Time Travel or portable SQL data recovery. The runbook is documentation, not evidence of a live rollback rehearsal. No production deployment, database, data, secret or Cloudflare resource was changed. Owner review and any controlled rehearsal remain pending.
