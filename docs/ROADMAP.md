# Vansvriksha Development Roadmap

This roadmap reflects the agreed focused production v1 scope. Professional UI/UX redesign is mandatory for v1. Photo upload, presentation exports and independently managed family branches are deferred.

## Release roadmap: Friends & Family beta to v1.0

Status: 2026-12-03. Production web and API are deployed. The Friends & Family beta evidence tracker is complete at 100/100 overall and 95/95 for the beta gate (Control 14 is excluded from the beta denominator but is itself complete). The beta gate is ready for the owner-approved gradual UAT process; this does not mean formal v1.0 is ready or approved. The authoritative remaining v1.0 tasks and release gate are maintained in [Production Readiness](PRODUCTION_READINESS.md).

### Gate 1 — bounded Friends & Family beta readiness (complete)

The 20-control evidence tracker is complete at 100/100 overall. The beta-only denominator excludes Control 14 and is 95/95 (100%). This closure includes the approved privacy/lifecycle policy, production edge checks, monitoring alerts, support and staged invitation plan, plus the encrypted production backup and disposable restore validation. See [BETA_READINESS_TRACKER.md](BETA_READINESS_TRACKER.md).

### Stage 2 — Friends & Family beta/UAT

The owner-approved bounded beta may proceed through gradual, manual invitations to close family, siblings and selected relatives, initially Viewer-only. Keep every family private; a verified Google account alone grants no family access, and another family is accessible only through an invitation and assigned role. Keep development and production data separate, monitor errors and feedback, and avoid bulk migration. Triage data-loss, access-control, privacy and account/invitation issues before expanding the cohort.

### Gate 3 — from beta/UAT to formal v1.0

Use [Production Readiness](PRODUCTION_READINESS.md) as the authoritative release checklist. Remaining v1.0 work includes:

- Finish the remaining M2.1 usability tasks and review UAT findings.
- Complete the final v1.0 route/permission and audit-coverage review.
- Reconcile production import/export data and verify schema constraints/indexes.
- Finish import preview, duplicate-resolution and historical date-precision work.
- Observe scheduled backups; review the rollback runbook and decide whether a controlled application rollback rehearsal is warranted.
- Publish release notes, run final production acceptance, obtain explicit owner approval, then create the v1.0 release/tag.

Photo upload/portraits, presentation exports, public sharing and independently managed family branches remain deferred. All families remain private.

**Scoring:** the beta tracker has a fixed, evidence-based denominator. No v1.0 percentage is published because no weighted v1.0 denominator has been agreed.

The M0–M5 milestone lists below preserve implementation history. If a historical checkbox conflicts with the current release status, [Production Readiness](PRODUCTION_READINESS.md) and [BETA_READINESS_TRACKER.md](BETA_READINESS_TRACKER.md) are authoritative.

## M0 — Product and engineering foundation
- [x] Product specification and architecture baseline
- [x] Conceptual data model and security baseline
- [x] Monorepo and workspace tooling
- [x] Shared TypeScript contracts
- [x] D1 migration workflow
- [x] Unit/integration test setup
- [x] GitHub Actions CI
- [x] Development deployment workflow
- [ ] Update and formally approve v1 product/architecture/security documentation

## M1 — Application foundation
- [x] React + TypeScript frontend
- [x] Cloudflare Worker API
- [x] D1 database and migrations
- [x] Family workspace creation and selection
- [x] Development frontend and API deployment
- [x] Canonical fictional sample family: compact eight-person fixture covering all relationship types across four generations; shared read-only Viewer access, personal hide/remove, and export/import into a user's private family

## M2 — Family tree engine
- [x] Person creation and profile editing
- [x] Life-status management and deceased-profile immutability
- [x] Historical date precision (exact, year, approximate, range, unknown)
- [x] Relationship domain and validation
- [x] Parent, spouse/partner and sibling relationship support
- [x] Interactive family-tree visualization
- [x] Ancestor and descendant views
- [x] Family summary statistics
- [x] Family data Excel-compatible import/export baseline (authorization hardening remains a v1 task)

## M2.1 — Complete the core family experience
- [x] Refine default avatar handling across member lists, tree cards and profile views (PR #236)
- [x] Consistent gender symbols and deceased memorial marker across directory, tree and profile views (PR #237)
- [x] Focused relationship editor with clear participant labels and a live direction preview (PR #238)
- [x] Import preview, validation and duplicate-resolution workflow (PR #245)
- [x] Preserve and validate historical date precision in imports (PR #245)
- [x] Final core-workflow usability pass: prevent invalid self-connections and clarify partial add-person linking failures (PR #240)
- [ ] Photo upload — explicitly deferred; not part of v1

## M3.1 — Authentication, collaboration and identity
- [x] Google authentication baseline
- [ ] Verify secure session lifecycle, expiry and revocation
- [x] Family invitations and membership baseline
- [ ] Complete and test Owner/Admin/Editor/Viewer permission matrix
- [x] Identity-claim database foundation: separate person-account links and pending claim records
- [x] API foundation: request claims, owner direct claim, Owner/Admin review, and Owner/Admin unlink
- [x] Enforce one account and one person per family through database uniqueness constraints
- [x] Audit claim request, approval, rejection, direct claim and unlink actions
- [ ] Add identity-claim and review controls to the family UI
- [ ] Verify pending claims grant no additional permissions with automated tests
- [ ] Verify race conditions, self-review prevention, uniqueness and cross-family isolation
- [ ] Display Google profile photo as an overlay, separate from the historical family portrait
- [ ] Implement authorized audited reassignment workflow
- [ ] Multi-user collaboration safeguards, concurrency handling and conflict feedback
- [ ] Workspace access and isolation tests

## M3.2 — Import/export authorization and data portability
- [x] Restrict family data import to Family Owner, family Admin and reason-gated Platform Super Admin
- [x] Deny Editor and Viewer at the import endpoint
- [x] Add a family-scoped, reason-gated, audited Platform Super Admin export endpoint
- [ ] Enforce authorization on preview, validation, commit and download paths
- [ ] Add negative tests for unauthorized roles and cross-family access
- [ ] Preserve and validate IDs, relationships, memberships, roles and ownership in migration/import workflows

## M3.3 — Security and authorization audit
- [x] Trace family, identity, invitation and platform-admin API authorization paths
- [x] Correct development Bearer token parsing
- [x] Hide import/export controls from Editor and Viewer roles
- [x] Add pending invitation listing and owner/admin revocation controls
- [x] Make invitation acceptance a single-use conditional database operation
- [x] Remove the implicit hard-coded Super Admin identity; require explicit environment configuration
- [x] Add focused positive and negative tests for sensitive route and role boundaries
- [x] Verify single-use invitation acceptance and revocation behavior using SQLite transaction semantics compatible with D1 batches
- [x] Close Super Admin import/export API policy gaps with reason-gated platform authorization and audit events
- [x] Add fixed-window rate limiting for Google sign-in and invitation create/accept endpoints
- [x] Review session expiry/revocation, origin checks, security headers and rate-limit data minimization
- [x] Verify CI on the audited commit via PR #41

## M4 — Professional UI/UX redesign (mandatory for v1) — COMPLETE
- [x] Agree and document a cohesive design system: colours, typography, spacing, borders, elevation and iconography
- [x] Redesign application branding, navigation and page hierarchy
- [x] Redesign workspace dashboard and family overview
- [x] Refine member cards and profile views
- [x] Redesign tree visualization, connectors, legends and interaction states
- [x] Improve responsive layouts for desktop, tablet and mobile
- [x] Improve empty, loading, success, warning and error states
- [x] Consistent dialogs, forms, buttons, controls and feedback
- [x] Accessibility pass: contrast, keyboard navigation, focus states and screen-reader labels
- [x] Performance and visual-regression review across key screens
- [x] Final cross-browser and device QA (user-confirmed)

## M5 — Security, production migration and launch readiness

Production web/API cutover completed 2026-11-23. The owner confirmed production Google sign-in, sample-family access, and API health with production D1 connected. This is a live controlled environment; the remaining release gates are tracked in [Production Readiness](PRODUCTION_READINESS.md). Do not treat deployment alone as formal v1.0 approval.
- [x] Build and test canonical sample-family access, read-only enforcement, personal hide/remove, and export/import into private family workspaces; deployed to development in PR #43
- [ ] Comprehensive authorization and API security review
- [ ] Strict cross-family data isolation and role-boundary tests
- [ ] Identity-claim uniqueness, approval and reassignment security tests
- [ ] Audit-log review and coverage
- [x] Production D1 backup automation, encrypted R2 storage, lifecycle retention and first weekly export/read-back checksum verification (PR #209; workflow run #3 on 2026-12-02)
- [x] Disposable D1 restore rehearsal for the encrypted R2 export; owner confirmed local decryption, scratch D1 import and successful validation on 2026-12-02
- [ ] Operational monitoring and error reporting
- [x] Separate production Cloudflare environment, D1 database, secrets and domains: production Worker/API and Pages frontend are deployed on the `production` branch with a separate D1 and custom domains.
- [x] Choose a clean production database for the initial beta; keep development family data in development and let users transfer selected families through export/import
- [x] Apply all ten migrations to the clean production database and complete a separate disposable D1 restore rehearsal; production data was untouched.
- [ ] Reconcile a selected-family export/import into production, preserving people, biographies, relationships, ownership, roles and tree rendering (basic production workbook export/import is owner-confirmed)
- [ ] Reconcile imported family records, memberships and relationship integrity; preserve the development fallback
- [ ] End-to-end acceptance testing with the three current test users and intended roles
- [ ] Production deployment checklist, rollback plan and release process
- [x] Add GitHub CI triggers for production pushes and pull requests (PR #54 merged to `main`; carry the workflow change to `production` before expecting checks there)
- [ ] Privacy, retention and account lifecycle review
- [ ] Production launch approval only after all v1 acceptance criteria pass

See [Production Readiness](PRODUCTION_READINESS.md) for current blockers and required evidence.

## Next major release — Deferred capabilities
- [ ] High-resolution full-tree PNG export and selected-branch export
- [ ] Export themes, layout and settings
- [ ] Read-only family share links, branch-scoped links, expiry and revocation
- [ ] Photo upload and media management
- [ ] Family timeline, stories, memories and historical-source enhancements
- [ ] Activity feed, notifications and advanced real-time collaboration
- [ ] Independently managed family branches and consent-based cross-family connections
- [ ] Additional presentation/export formats

## Definition of done

A milestone item is complete when implementation, tests and documentation are finished; type checks and CI are green; authorization and privacy implications are reviewed; and the intended deployment has been verified.

A formal release is created only after every included v1 acceptance criterion is validated and the intended production deployment succeeds. Development commits are not automatically releases.


## Production D1 backup milestone — 2026-12-02

The production backup and recovery milestone is complete: PR #209 is merged to `main`; the dedicated private R2 bucket and lifecycle policies are provisioned; the production-only workflow uses age encryption and separate Cloudflare credentials; the first weekly production export plus manifest passed R2 read-back checksum verification in GitHub Actions run #3; and the owner confirmed local decryption and successful import/validation in a disposable D1 database. Production was not restored or modified. Any production restore requires separate explicit approval.


## Production D1 recovery rehearsal completed — 2026-12-02

The owner confirmed successful local download/decryption of the encrypted R2 backup using the offline age identity, followed by import and validation in a disposable D1 database. Production was not used as a restore target or modified. The backup-and-recovery milestone is complete; retain the offline age identity securely and repeat recovery tests periodically.


## Production rollback runbook — 2026-12-02

Added `docs/PRODUCTION_ROLLBACK.md` to document application rollback for Cloudflare Pages and Workers, incident response, post-rollback checks and the separate approval requirements for destructive D1 recovery. This closes the documentation draft; it does not mean rollback has been rehearsed or that a production restore is authorized.
