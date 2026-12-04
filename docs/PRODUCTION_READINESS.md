# Production Readiness

Vansvriksh production web and API are deployed for controlled friends-and-family verification. This document records the evidence, owner-approved waivers and operational follow-ups for the v1.0.0 release published on 2026-12-03. Release approval and the limits of the available evidence are recorded explicitly below.

## Current state

Status reviewed 2026-12-04 against the production-readiness record, GitHub release and current repository state. This document is the authoritative v1.0.0 release evidence and post-release follow-up record. It is deliberately separate from the Friends & Family beta score.

- **Beta gate:** all 20 evidence controls are complete (100/100 overall); the bounded beta gate is 95/95 (100%) because Control 14 is a production-backlog control and is excluded from that denominator. The encrypted backup/recovery work in Control 14 is now complete as well. See [BETA_READINESS_TRACKER.md](BETA_READINESS_TRACKER.md).
- **Production environment:** the web app and API are deployed on separate production Cloudflare resources and domains. The production Worker uses the separate vansvriksh-production D1 database. Development remains isolated on its own Pages project, Worker, D1 database and domains. Production health, Google sign-in and the shared sample family have been owner-verified.
- **Database baseline:** the owner confirmed production migrations 0001–0015 are applied, and Wrangler's read-only remote inventory reported no migrations pending on 2026-12-03. Portrait/photo upload remains outside the focused v1.0 scope even though migrations 0011–0012 are applied. The sample-family audit is recorded in [PRODUCTION_DATA_RECONCILIATION.md](audits/PRODUCTION_DATA_RECONCILIATION.md).
- **Authorization and integrity:** the role, invitation, identity-claim, relationship, family deletion and workbook-import hardening series is merged with automated unit and local-D1 integration coverage. The bounded beta tracker accepts this evidence under the agreed automated-test-first approach. The source-level v1.0 authorization review is complete and recorded in [ROUTE_AUTHORIZATION_AUDIT.md](ROUTE_AUTHORIZATION_AUDIT.md); the production import/export reconciliation evidence remains unverified; on 2026-12-03 the owner waived it as a v1.0 release gate. The waiver does not convert the aggregate-only audit into round-trip evidence. Do not reopen completed beta controls as duplicate pre-UAT blockers.
- **Production edge and monitoring:** production TLS, health/D1 connectivity, CORS allow/deny behaviour, no-store/nosniff headers, cookie/error source review, deployed invocation-log review and actionable failure-alert delivery have completion evidence in the beta tracker.
- **Privacy and lifecycle:** owner-approved policy is seven-day session and invitation validity; expired session and expired/revoked invitation rows are retained but unusable; family and platform audit records are retained for 90 days; account deletion is manual and owner-reviewed. Encrypted backup retention is weekly 56 days and monthly/pre-migration 365 days. See [SECURITY.md](SECURITY.md).
- **Backup and recovery:** production-only age-encrypted D1 exports are uploaded to the private vansvriksh-d1-backups-production R2 bucket, with checksum-verified read-back and lifecycle retention. The first export succeeded on 2026-12-02; the owner completed local decryption and import/validation in a disposable D1 database. Production D1 was not restored or modified. On 2026-12-03, the owner waived scheduled-run observation as a v1.0 release gate and confirmed backup/recovery works. Continue observing scheduled runs and periodically rehearse disposable recovery as routine operations.
- **Rollback:** [PRODUCTION_ROLLBACK.md](PRODUCTION_ROLLBACK.md) documents coordinated Pages/Worker rollback and the separate approval path for D1 recovery. Owner review and any approved controlled rehearsal remain pending. Documentation is not evidence that rollback has been rehearsed.
- **Release status:** production remains live for controlled use. The owner approved the v1.0.0 go/no-go on 2026-12-03; the versioned candidate deployed successfully to production Pages on 2026-12-03 (commit `48d99a2`), and annotated tag `v1.0.0` was created on that deployed commit. The public [Vansvriksh v1.0.0 GitHub Release](https://github.com/vtrravikumar/family-tree/releases/tag/v1.0.0) and release notes were published on 2026-12-03. No aggregate v1.0 percentage is published because a weighted denominator has not been agreed; the checklist below is the source of truth.

## Deferred portrait feature — explicitly outside v1.0 scope (historical reference, updated 2026-12-03)

PR #134 contains a candidate implementation for private person portraits and the associated family-tree/profile UI integration. Photo upload/media management remains outside v1.0 scope. On 2026-12-03, the owner confirmed production migrations 0001–0015 are applied, including migrations 0011–0012; Wrangler's read-only inventory reported no migrations pending. This confirms schema state only and does not authorize or claim portrait feature acceptance.

- A full `production...main` comparison found 22 commits ahead on `main` and two production-only merge commits (PRs #116 and #120). The reverse comparison has no production-only file changes. The actual content delta is 16 files covering portrait storage/API, UI integration, production environment configuration, CI/deployment safeguards and related documentation. Earlier beta-readiness and Viewer-only work is already represented in the production tree; no separate replay of unrelated development features is required.
- Development R2 bucket `vansvriksh-person-photos-dev` and production R2 bucket `vansvriksh-person-photos-production` both exist. Production bucket creation was observed by Wrangler on 2026-11-26 at 07:44:40 UTC.
- Production Wrangler 4.168.0 dry-run resolves the production Worker, `vansvriksh-production` D1 and `vansvriksh-person-photos-production` R2 binding.
- Production R2 privacy inspection passed: public `r2.dev` access is disabled and no custom domain is connected (PR validation run #45780620686).
- Historical snapshot from 2026-11-26: read-only inventory reported `0011_person_portraits.sql` and `0012_person_photo_cleanup.sql` pending. This state was superseded on 2026-12-03 by the owner-confirmed 0001–0015 baseline and Wrangler's no-pending-migrations result.
- PR validation run #45780700838 passed typecheck, tests, build, production Worker dry-run, bucket existence and privacy checks.
- Development Worker deployment completed with the separate dev D1/R2 bindings. The development API fallback hostname was corrected to `api-dev.vansvriksh.vtrrk.in` in App, FamilyTree and PersonPhotoManager.
- A guarded manual portrait Worker workflow was prepared against the earlier pending-migration state. Since migrations 0011–0012 are now applied, review and update its pending-migration guard before any future portrait deployment; this audit did not run that workflow.
- **Still outstanding:** any separately scoped portrait frontend promotion and authenticated acceptance of upload/read/replace/delete, Viewer denial and deceased-profile immutability. Production migrations 0011–0012 are already applied; no additional portrait migration was applied during this audit.
- This portrait release is separate from the Friends & Family beta score above. The production backup automation is complete; the portrait release acceptance items remain outstanding.

## Authoritative v1.0 production-readiness checklist

The bounded Friends & Family beta gate and v1.0.0 release are complete. The items below preserve the evidence, explicit waivers and operational follow-ups; they should not be interpreted as unfulfilled release gates where an owner waiver is recorded. This checklist intentionally has no percentage: unlike the beta tracker, no approved weighted denominator exists for v1.0, and a simple count would imply that all tasks carry equal risk.

### 1. Product scope and UAT
- [x] Confirm the focused v1.0 scope: private family workspaces, Google sign-in, invitation-controlled membership, family roles, core tree/profile workflows and family data portability.
- [x] Keep all families private. A verified Google account alone grants no family access; access to another family is only through an invitation and assigned role. Public family trees and public sharing are out of scope.
- [x] Complete the final M2.1 core-usability work: final core-workflow usability pass completed (PR #240).
  - [x] Avatar fallbacks work across the directory, tree cards and profile portraits (PR #236).
  - [x] Gender labels/symbols and deceased memorial cues are consistent across profiles (PR #237).
  - [x] Relationship editor provides participant labels and a live direction preview in the connect form and edit dialog (PR #238).
- [x] Review Friends & Family UAT feedback received to date; no release-blocking findings were reported in the feedback summarized on 2026-12-03.
  - Three family members reported positive feedback on ease of use, detail, and Google sign-in. They also liked photo addition.
  - A PDF printout of the tree was requested; keep it in the backlog, outside the current v1.0 presentation-export scope.
  - Place-of-birth fields and editing immediate first-level relationships were already incorporated.
  - The previously reported relationship-choice mismatch and similar-looking spouse/parent connectors were corrected (PRs #215 and #233–#235); avatar/memorial cues and relationship editing were also addressed (PRs #236–#240).
  - Continue gradual post-release UAT and triage any new reports; the v1.0.0 release has already been approved and published. Portrait/photo rollout remains outside formal v1.0 scope under the existing decision.
  - The earlier owner-reported sample-tree count was clarified: the sample has eight profiles and fits in preview; the 57-profile count belongs to the separate Raman family (PR #218).

### 2. Security and authorization
- [x] Complete the bounded-beta authorization evidence standard: route inventory, role-boundary and write-time authorization regressions, identity-claim race/uniqueness/self-review coverage, and cross-family resource-ID negative tests are recorded in the beta tracker.
- [x] Complete the source-level v1.0 authorization review against the current route inventory, permission boundaries and audit-event coverage. The supplemental route inventory is recorded in [ROUTE_AUTHORIZATION_AUDIT.md](ROUTE_AUTHORIZATION_AUDIT.md); portrait audit writes were made atomic in PR #244. CI passed on PR #244 (run #947) and on the full preview-to-main promotion (run #951). Live production smoke acceptance remains a separate checklist item.
- [x] Verify production edge safeguards and deployed invocation logging: TLS, health/D1 response, CORS allow/deny, security headers, cookie/error source review and the sampled production invocation-log review are recorded complete.
- [x] Approve and document session, invitation, account-deletion and audit-retention policy. Do not add self-service account deletion, revoke-all-sessions or physical deletion of expired session/invitation rows without a separate product and policy decision.

### 3. Production data and portability
- [x] Apply and verify the current production schema baseline through migrations 0001–0015 (Wrangler reported no migrations pending; owner confirmed this baseline on 2026-12-03).
- [x] Verify production schema constraints and indexes against the checked-in migrations and expected data model.
- [x] Confirm a selected-family development-to-production transfer preserves people, biographies, relationships, memberships/roles and rendered tree behaviour.
- [x] Owner waiver (2026-12-03): remove representative production import/export reconciliation as a v1.0 release gate. Its evidence status remains unverified; this checkbox records the release decision, not a completed round-trip.
  - Development-preview evidence: on 2026-12-03 the owner confirmed all eight fictional sample profiles fit in the preview tree view (PR #218). This verifies the preview layout only.
  - Read-only schema inventory on 2026-12-03 matched all 22 migration-managed application tables and all 24 named indexes, with no missing or unexpected indexes; invitation actor columns and the expected partial unique indexes were present. The audit found one sample family, eight profiles, twelve relationships and five memberships (one owner, four viewers). Relationship-type counts match the canonical fixture; foreign-key check returned no rows; sample endpoint/self-link, parent-cycle, owner-membership and date-field diagnostics were all zero. Wrangler denied `PRAGMA integrity_check` with `SQLITE_AUTH`, so database page integrity remains unverified. No production export/import was performed; production rendering and the end-to-end import/export reconciliation remain unverified. The owner waived this evidence gap as a v1.0 release gate on 2026-12-03; do not describe the round-trip or rendering as verified.
- [x] Verify backend import prevalidation and atomic D1-batch rollback for malformed late rows and forced database failures (PR #68 local-D1 integration coverage).
- [x] Complete import UX and edge cases: user-facing workbook preview/validation, duplicate-row resolution and historical date-precision handling (PR #245; CI run #949, also included in passing promotion run #951).

### 4. Operations and recovery
- [x] Verify separate production Pages, Worker, D1, domains and fail-closed production API configuration.
- [x] Verify production edge checks and actionable monitoring/alert delivery; continue normal operational monitoring.
- [x] Deploy encrypted production D1 backup automation, private R2 storage, checksum-verified read-back, lifecycle retention and a successful disposable-D1 recovery rehearsal.
- [x] Owner disposition (2026-12-03): remove scheduled weekly-run observation as a v1.0 release gate; the owner confirms backup/recovery works. Continue observing the configured schedule as routine operations. The documented successful export was manually triggered; a successful scheduled run was not recorded in the evidence available for this update.
- [x] Document the production application rollback and D1 recovery decision boundaries in [PRODUCTION_ROLLBACK.md](PRODUCTION_ROLLBACK.md).
- [x] Owner reviewed the rollback runbook on 2026-12-03. No controlled application rollback rehearsal or production D1 restore was authorized or performed; either remains subject to a separate plan and approval.

### 5. Release and approval
- [x] Prepare final v1.0 release-note text covering scope, known limitations, data handling and recovery expectations: [v1.0.0 release notes](releases/v1.0.0.md). The final text was published with the v1.0.0 GitHub Release on 2026-12-03; this item records preparation of the release content.
- [x] Publish final release notes with the approved candidate after owner go/no-go: [Vansvriksh v1.0.0 GitHub Release](https://github.com/vtrravikumar/family-tree/releases/tag/v1.0.0) (2026-12-03).
- [x] Owner waiver (2026-12-03): remove the full final production smoke/acceptance pass as a v1.0 release gate. Full acceptance evidence remains incomplete; the edge and sample Viewer checks below are partial evidence only. This waiver does not confirm fresh sign-in, role-specific family access, invitation flows, or release-candidate acceptance. Production import/export reconciliation is separately excluded by the owner waiver under item 3.
  - [x] Read-only production edge portion rerun on 2026-12-03: GitHub Actions run [#47133716300](https://github.com/vtrravikumar/family-tree/actions/runs/47133716300) passed TLS, production API/D1 health, security headers and CORS checks. It used no authenticated session or family data.
  - [x] Read-only production application smoke on 2026-12-03 using the existing authenticated session and shared sample family: the family dashboard loaded, the tree rendered eight profile nodes, and selecting a sample profile opened its details panel. The profile panel exposed no edit or delete actions. This verifies the sample Viewer path only; no private family was opened, no invitation was accepted, and no production data was changed or exported.
  - The checks above do not constitute full production acceptance. No fresh sign-in, role matrix, invitation flow, production write, or export was performed.
- [x] Owner go/no-go (2026-12-03): approve v1.0.0 for release, accepting the documented waivers and unverified evidence. This approval does not convert the full production smoke, production import/export round-trip, scheduled-run observation or page-level integrity check into verified results.
- [x] Create annotated tag `v1.0.0` on the deployed candidate commit `48d99a2` (2026-12-03). The tag was created after owner go/no-go and recorded waivers. The public GitHub release and its notes were published on 2026-12-03 (PR #258).

### Explicitly deferred from v1.0
- Private person photo upload/portrait management (migrations 0011–0012 are applied; feature acceptance remains deferred).
- Full-tree and selected-branch presentation exports.
- Independently managed family branches and advanced collaboration.
- Public family trees or public share links.

The beta score is not a substitute for these v1.0 gates. Production deployment, a successful backup, or a 100% beta score does not independently authorize a v1.0 release.

## Historical readiness notes

The dated entries below preserve the evidence trail and decisions made during beta preparation. Their old counts, checklists and statements of pending work are historical snapshots, not current blockers. The current state and authoritative v1.0 checklist above supersede them.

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
