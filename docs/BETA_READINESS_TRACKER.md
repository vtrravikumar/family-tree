# Friends & Family Beta Readiness Tracker

**Baseline date:** 2026-11-24  
**Latest evidence update:** 2026-12-02 (encrypted production D1 backup and disposable restore rehearsal verified; privacy retention policy clarified)  
**Scope:** The minimum safe, bounded Friends & Family beta — not full v1.0.  
**Scoring:** 20 evidence-based controls, each worth 5 points. Complete = 5; partial = 2.5; not evidenced = 0. The score is earned points divided by 100. Automated unit and local-D1 integration tests, source review and green CI are accepted evidence for implementation/security controls when they exercise the relevant behaviour; a live production-like test is not automatically required before a bounded Friends & Family UAT.

## Current score

| Measure | Result |
|---|---:|
| Evidence score (all controls, including production backlog) | **95 / 100 (95%)** |
| Beta-gate readiness (production-backlog work excluded) | **95 / 97.5 (97.4%)** |
| Remaining beta-gate points | **2.5 points** |
| Production-backlog points (not a beta blocker) | **2.5 points** |
| Remaining | **5 points** |
| Confidence of reaching 100% | **85% within 1 focused week** |
| Confidence basis | Remaining work is finite and mostly operational setup, beta guidance and owner decisions; confidence is conditional on no new security/data-integrity issue and timely owner-side checks. |

This is a deliberately separate score from v1.0 completion. Deferred features such as photo upload, full-tree presentation export and advanced collaboration do not reduce beta readiness.

## Latest engineering evidence — 2026-11-25

- PR #110 merged on 2026-11-25. It records the approved account- and family-deletion request route (**vtr.ravikumar@gmail.com**), documents the existing Owner-only, explicit-confirmation in-app family deletion API, and distinguishes account deletion from family deletion. Validation, Cloudflare Pages dev and production, and Workers production checks succeeded; development deployment was skipped as expected. Merge commit: `9facfedbd6b53135f02fc24369dc696516938a86`.
- The privacy/support document has source-verified session/logout, invitation, member-removal and family-deletion facts; the owner-approved account-deletion process and support route; and incident/rollback instructions. Control 17 remains complete; the 2026-12-02 clarification now explicitly applies 90-day audit retention to both family and platform records and retains expired session/invitation rows.

- PR #107 production edge verification workflow was manually run on `main` on 2026-11-25; [workflow run 45601381941](https://github.com/vtrravikumar/family-tree/actions/runs/45601381941) succeeded. From a GitHub-hosted runner, TLS certificate validation, production API health (HTTP 200, production environment, D1 connected), `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, allowed-origin credentialed CORS preflight, absence of CORS permission for an unapproved origin, and server-side rejection of an unapproved-origin POST (HTTP 403, `origin_not_allowed`) all passed. The run used no authenticated session, family data, secrets or production writes. This closes the live TLS/CORS/health/header portion of control 15; deployed production invocation review is now complete as recorded below, closing control 15 at 5/5.

- PR #101 actionable beta health alerts is merged. Controlled failure test on 2026-11-25 (workflow run #3, [run 45599198715](https://github.com/vtrravikumar/family-tree/actions/runs/45599198715)) intentionally failed the health-check job; the notification job succeeded and created [issue #103](https://github.com/vtrravikumar/family-tree/issues/103), assigned to `vtrravikumar`. A second controlled run reused the existing alert rather than creating a duplicate. Test alert #103 was closed after verification. Normal scheduled run #2 completed successfully. This verifies the alert delivery path; the simulated failure is not evidence of an actual service outage.

The authorization and data-integrity hardening series is now merged to `main`:

- PR #59: identity-claim review race/uniqueness protections.
- PR #60: route-level authorization and member-roster visibility.
- PR #61: identity unlink rechecks Owner/Admin authority at mutation time; audit and claim withdrawal are gated on successful unlink.
- PR #62: invitation creation rechecks current authority and allowed offered role in the INSERT.
- PR #64: invitation revocation rechecks Owner/Admin authority at mutation time.
- PR #65: person profile updates recheck the current editable role at mutation time.
- PR #66: person delete/restore/deceased transitions recheck Owner/Admin authority at mutation time.
- PR #67: relationship create/update/delete enforce write-time membership, role, person scope, duplicate and ancestry-cycle constraints.
- PR #68: workbook imports are prevalidated and applied in one authorized D1 batch; local D1 tests cover malformed late rows and rollback after a forced database failure.
- PR #69: family deletion rechecks Owner authority inside the delete statement.
- PR #70: identity-claim creation/direct linking rechecks membership, person scope and Owner authority in the write.
- PR #73: person creation rechecks role and family/person constraints in the write and gates the audit record on success.
- PR #58: D1 backup/recovery runbook merged; its previously pending operational decisions were subsequently approved and implemented through PR #209.
- PR #83: corrected Admin role display in the member roster; development deployment was owner-verified.
- 2026-11-25 development UI acceptance: Owner, Admin, Editor and Viewer role display/transition checks were owner-confirmed. Admin protected controls and Viewer read-only behavior were observed. This is UI smoke-test evidence only; the full action/API matrix and production acceptance remain open.

The merged changes have passing validation and applicable Workers/Pages checks. They are merged to `main`; this does not by itself prove production promotion. The beta score is 85/100: controls 10–12, 16 and 19 are now complete based on source review, automated unit/local-D1 evidence and a verified monitoring alert path. Live production-like role replay is intentionally deferred to Friends & Family UAT and is not treated as a pre-UAT gate.

## Scored evidence checklist

| # | Control / evidence required | Status | Points | Evidence / remaining work |
|---:|---|---|---:|---|
| 1 | Core family workflows: create/select family, people, relationships and tree views | Complete | 5 | Core application is implemented; production family creation and family/tree operation were owner-confirmed. |
| 2 | Shared sample family is available and server-enforced read-only | Complete | 5 | Sample family deployed; family mutation guard and production sample access are recorded. |
| 3 | Professional UI/UX and responsive QA | Complete | 5 | M4 redesign marked complete; cross-browser/device QA owner-confirmed. |
| 4 | Production Google sign-in and API/D1 health | Complete | 5 | Owner confirmed Google sign-in; production health reports production environment and connected D1. |
| 5 | Development/production isolation and fail-closed production frontend config | Complete | 5 | Separate Pages, Worker, D1 and domains; production API URL guard merged to production and Pages deployment owner-confirmed. |
| 6 | Production database schema/migrations established | Complete | 5 | All ten migrations 0001–0010 applied to clean production D1. |
| 7 | Selected-family development-to-production transfer | Complete | 5 | Owner confirmed people, biographies, relationships, memberships/roles and rendered tree after transfer. |
| 8 | Production family creation and workbook export/import usable | Complete | 5 | Owner-confirmed production family creation and workbook export/import. |
| 9 | Functional Owner/Admin/Editor/Viewer and invitation flows | Complete | 5 | Owner explicitly confirmed role and invitation flows tested successfully. This is functional confirmation, not exhaustive route proof. |
| 10 | Route-level authorization and role-boundary audit | Complete | 5 | Source route inventory plus automated role/authorization regressions cover family read/write roles, roster visibility, person and relationship mutations, invitation administration, member-role changes, identity claims, imports, family deletion and platform-only routes. CI runs unit and local-D1 integration suites. Any defects found during UAT are handled through the normal defect process; exhaustive live route replay is not a pre-UAT gate. |
| 11 | Identity-claim security: pending state, self-review, uniqueness and race handling | Complete | 5 | Automated unit and local-D1 integration coverage exercises claim creation, requester scoping, Owner/Admin review, self-review denial, stale pending state, competing approve/reject actions, uniqueness conflicts, atomic unlink and audit gating. Live observations during UAT are welcome but are not a prerequisite to inviting the bounded test group. |
| 12 | Cross-family/resource-ID tampering negative tests | Complete | 5 | Local-D1 integration test `rejects foreign-family resource IDs across member, invitation, identity, person and relationship mutations` exercises foreign resource IDs and verifies denials, unchanged foreign records and no foreign audit writes. Existing tests also cover foreign family/person substitutions. Live production-like replay is deferred to UAT feedback rather than treated as a pre-UAT gate. |
| 13 | Local D1 integration test capability and CI execution | Complete | 5 | PR #59 added real local D1/SQLite integration tests; PR #62's latest CI run is green. Green CI is not equivalent to merged code or production deployment. |
| 14 | Backup/recovery operating procedure, access and retention | **Complete — production backup and restore validated** | 5 | PR #209 is merged to `main`. Dedicated private R2 storage, lifecycle retention, separate provisioning/backup credentials, age encryption and weekly schedule are operational. GitHub Actions run #3 on 2026-12-02 uploaded the encrypted SQL and manifest, read both back and checksum-verified them. The owner subsequently confirmed successful local download, decryption with the offline age identity, import into a disposable D1 database and recovery validation. Production D1 was not restored or modified. Retain offline key custody and periodically rehearse recovery. |
| 15 | Production edge/security verification: CORS, cookies, TLS, headers, safe errors/logging | Complete | 5 | PR #107 [workflow run 45601381941](https://github.com/vtrravikumar/family-tree/actions/runs/45601381941) passed live production TLS validation, health/D1 response, no-store/nosniff headers, allowed credentialed CORS preflight, denied-origin no-ACAO and denied-origin POST (403). Source tests/review cover secure HttpOnly SameSite=Lax session cookie attributes and generic API errors. On 2026-11-25, production invocation details for `GET /v1/families/sample-family-v1/identity` were reviewed: the cookie header value was redacted, request/response bodies and credentials were not present, and the event exposed only method/path, response status and operational metadata. This closes the deployed-log evidence for the bounded beta. Client IP/geolocation metadata is visible; the owner-approved audit retention period is 90 days for both family and platform audit records. |
| 16 | Actionable operational monitoring and failure alerts | Complete | 5 | PR #101 merged. Normal monitor run #2 succeeded for dev/prod; controlled failure run #3 failed the health job as intended and notification job succeeded, creating assigned GitHub issue #103. Second test run reused the alert (no duplicate); test issue closed after verification. Evidence: [run #3](https://github.com/vtrravikumar/family-tree/actions/runs/45599198715), [issue #103](https://github.com/vtrravikumar/family-tree/issues/103). |
| 17 | Beta privacy and lifecycle policy | Complete | 5 | Owner-approved policy: seven-day session expiry; seven-day invitation expiry; expired session and invitation rows retained but unusable; 90-day retention for both family and platform audit records; manual owner-reviewed account deletion; encrypted D1 backups retained weekly 56 days and monthly/pre-migration 365 days. The production scheduled cleanup invocation on 2026-11-30 completed with outcome `ok`; its export does not report deleted-row counts. No self-service account-deletion endpoint is claimed. Participant wording and `SECURITY.md` now reflect the clarified policy. |
| 18 | Support contact, incident handling and rollback instructions | **Complete** | **5** | PRs #102 and #109 document WhatsApp with the owner, email fallback at vtr.ravikumar@gmail.com, incident response steps and application rollback guidance. PR #110 confirms the same email for account/family-deletion requests. Owner explicitly approved Control 18 and its participant-facing support/incident wording on 2026-11-25. |
| 19 | End-to-end acceptance using the intended beta accounts and roles | Complete | 5 | Owner confirmed the intended account/role acceptance is checked and complete, including Owner, Admin, Editor and Viewer. Existing automated regressions cover role permissions, invitation lifecycle, identity claims, family isolation and cross-family resource IDs. Development acceptance is closed; retain production UAT findings in the normal defect process. |
| 20 | Bounded beta notes and explicit invitation go/no-go | **Complete** | **5** | Owner approved a bounded, staged Friends & Family cohort: close family, siblings and selected relatives, initially Viewer-only. Owner will issue invitations manually in an organized, gradual sequence; no automated or bulk invitation campaign. Owner approved this staged approach on 2026-11-25. The owner has confirmed open registration for any verified Google account. A Google account alone grants no family access; participation in Komal Family or Raman Family requires a valid invitation to that family and its assigned role. |
|  | **Total** |  | **92.5 / 100** |  |

## Immediate work queue

### Engineering / repository work
1. Keep the route inventory and automated role/security regressions current; add tests when code changes or a defect is found. No duplicate live route-by-route replay is required before UAT.
2. Use Friends & Family UAT to collect real-user findings on role behaviour, family isolation, invitations and identity claims. Triage and fix any defects before expanding the beta.
3. Review the deployed import/export behavior and reconcile record counts, memberships, relationships and audit rows after a representative import.
4. Keep the beta tracker and route audit synchronized with merged evidence; do not count CI alone as live acceptance.

### Operational / owner verification
5. **Production backlog (after beta):** decide and approve D1 backup destination, schedule, retention and access controls; then complete an approved SQL export and disposable restore rehearsal.
6. CORS preflight, secure-cookie, TLS/header and deployed invocation-log evidence are complete for Control 15.
7. Configure actionable monitoring/alerts and verify the notification path.
8. Record privacy/session/invitation/audit retention decisions and account deletion/revocation expectations.
9. Prepare the bounded UAT cohort, instructions, feedback channel and issue-triage process. Friends & Family use is the live acceptance phase; production-style certification remains part of the later v1.0 release process.

## Confidence assessment

**85% confidence of reaching the 100% beta gate within 1 focused week** is a planning estimate, not a guarantee.

Why confidence is reasonably high:
- The product is already deployed in a separated production environment.
- Core family creation, role/invitation flows, workbook portability and a selected-family transfer have owner-confirmed evidence.
- Authorization and data-integrity hardening across PRs #59–#70 and #73 is merged, with CI and local-D1 evidence. PR #78 additionally closes the identity-claim review stale-role race by checking current Owner/Admin membership at write time. These changes, together with the local-D1 foreign-resource-ID regression, satisfy the pre-UAT automated evidence standard. Real-world feedback and any environment-specific defects will be gathered during UAT.
- The remaining checklist is bounded and does not require building the deferred v1.0 feature set.

What could reduce confidence:
- A newly discovered authorization or data-integrity flaw.
- A failed production-like role/acceptance test.
- Delays in owner-side policy decisions, monitoring setup or operational verification.
- A newly identified backup/recovery risk that materially changes the bounded beta risk assessment; otherwise backup implementation remains in the production backlog.

## Scoring rules and release guardrails

- A PR with green CI is **validated code**, not automatically merged or deployed. Draft PR work remains partial until reviewed and merged.
- Production deployment, production D1 export/restore/migration, secrets changes and production resource changes require separate explicit owner approval.
- Do not open the Friends & Family beta merely because the beta-gate score reaches 100%; review the pre-UAT safety gates and explicitly approve the go/no-go. Control 14 is tracked separately as production backlog and is not part of this beta gate. UAT is the planned live-user acceptance phase, not a prerequisite that must be completed before inviting the UAT cohort.
- Recalculate this score only when evidence changes. Keep v1.0-only and deferred product features out of this beta denominator.

- PR #71 (route-authorization follow-up findings) and PR #72 (beta acceptance checklist) are merged to `main`.
- PR #73 (person creation authorization-atomicity) is merged to `main`; its local D1 integration test verifies the person and matching audit record.


## UAT approach decision — 2026-11-25

The owner has chosen an automated-test-first approach for the bounded Friends & Family beta:

- Source review, automated unit tests, local-D1 integration tests and CI are the pre-UAT evidence for route authorization, identity-claim security and cross-family resource isolation (controls 10–12).
- Do not create duplicate live-environment test campaigns solely to replay already-covered automated cases before UAT.
- Friends & Family UAT is the live acceptance phase. Real users will exercise the application and report usability, role, invitation, family-isolation and data-integrity findings.
- Triage UAT findings, fix confirmed defects and add regression tests. Escalate immediately if a security or data-integrity issue is reported.
- This decision does not waive basic operational safeguards, an explicit beta go/no-go, or the deeper production verification required for formal v1.0.



## Intended-account acceptance closure — 2026-11-25

The owner confirmed that the intended account/role acceptance checks are already completed and verified. Control 19 is therefore closed at 5/5. This confirmation supersedes the earlier partial-status note; no additional duplicate manual test campaign is required. Any future UAT findings remain subject to normal defect triage and regression coverage.


## Backup/recovery scope decision — 2026-11-25

The owner confirmed backup/recovery is not a blocker for the bounded Friends & Family beta. Control 14 remains partially evidenced at 2.5/5 for transparency, but its remaining 2.5 points are excluded from the beta-gate denominator and moved to the production backlog. The runbook remains available for later production-readiness work. This decision does not mark backup/recovery complete or authorize R2 provisioning, production export/restore, secrets, schedules or retention changes.


## Control 18 owner approval — 2026-11-25

The owner explicitly approved Control 18, including the participant-facing support, incident-handling and rollback note. Control 18 is closed at 5/5. The approved support route remains WhatsApp with the owner as primary and vtr.ravikumar@gmail.com as the email fallback.


## Production invocation-log review — 2026-11-25

The owner reviewed a production invocation detail for `GET /v1/families/sample-family-v1/identity` in Cloudflare Workers Observability. The cookie header value was explicitly redacted. The event contained request method/path, response status and operational metadata; no request or response body, session token, invitation code or family-record content was present in the displayed event. Client IP and approximate geolocation/connection metadata were visible; the owner subsequently approved 90-day retention for both family and platform audit records. Together with the successful production edge workflow and source-reviewed cookie/error handling, this closes Control 15 at 5/5.


## Participant privacy/lifecycle wording approval — 2026-11-26

The owner explicitly approved the participant-facing privacy and lifecycle disclosures in `docs/BETA_PARTICIPANT_NOTES.md` on 2026-11-26. The approved wording clearly states family-membership access (Google sign-in alone grants no family access), authorized-family sharing, sensitive-data minimization, consent for living-relative details, seven-day session and invitation expiry, sign-out guidance, manual owner-reviewed account deletion, participant responsibility to retain appropriate copies, and the encrypted backup and owner-operated recovery arrangements.

This closes Control 17 at 5/5. The owner supplied the Cloudflare production scheduled-invocation CSV for 2026-11-30. It records a successful `scheduled` event at 02:17:41 UTC (07:47:41 IST), cron `17 2 * * *`, outcome `ok`, 632 ms wall time and 2 ms CPU time. The export does not expose the number of deleted audit rows; the scheduled handler is being improved to emit privacy-safe structured counts for future runs.


## Production D1 backup implementation update — 2026-12-02 (superseded by the recovery validation immediately below)

The following initial implementation note was written before the owner completed the restore rehearsal. Its partial score is superseded by the completed 5/5 Control 14 entry and recovery validation below. PR #209 deployed the production-only encrypted D1-to-R2 workflow. The dedicated bucket `vansvriksh-d1-backups-production` has lifecycle retention (weekly 56 days; monthly and pre-migration 365 days), and the first weekly backup succeeded in GitHub Actions run #3 on 2026-12-02. The workflow encrypted the production SQL export with age, uploaded the SQL and manifest, read both objects back and verified checksums, then removed the runner's plaintext export.

The disposable restore rehearsal is intentionally deferred until the owner has local repository access to use the offline age private identity. No production restore has been attempted. This work remains outside the bounded Friends & Family beta-gate denominator and does not change the beta-gate score. The overall evidence score remains 95/100 until the restore control is fully evidenced under the tracker's scoring rules.


## Production D1 backup and recovery validation — 2026-12-02

The owner confirmed successful completion of the local restore rehearsal for the independent encrypted production SQL export: download from R2, local decryption with the offline age identity, plaintext verification, import into a disposable D1 database and successful validation. No production restore was performed. Control 14 is now 5/5. This production-backlog evidence does not change the bounded Friends & Family beta-gate denominator or score because Control 14 remains excluded from that beta denominator. The previously recorded overall evidence score is not recalculated in this update; only the Control 14 score is updated from 2.5/5 to 5/5.


## Privacy retention policy clarification — 2026-12-02

The owner confirmed that the 90-day D1 application audit retention applies to both family and platform audit records. Expired session rows and expired/revoked invitation rows are retained for operational purposes; their expiry or revocation prevents use and does not trigger physical row deletion. The seven-day session and invitation validity periods remain unchanged. The participant notes and security baseline now document the encrypted backup lifecycle (weekly 56 days; monthly and pre-migration 365 days) and the completed owner-operated recovery rehearsal. This clarification does not add a self-service account-deletion or revoke-all-sessions feature.

## Historical score and evidence reconciliation note — 2026-12-02

Some earlier narrative entries in this tracker preserve the state at the time they were written (including the 2026-11-25 backup deferral and pre-rehearsal Control 14 partial score). They are historical and are superseded by the current scored checklist and dated completion sections. The beta score table is maintained separately from the production-readiness action count; neither should be inferred from the other's denominator.
