# Production Rollback and Recovery Runbook

Status: **Owner reviewed 2026-12-03 — no rollback rehearsal or data restore has been executed.** This runbook documents the operator procedure and separate approval boundaries; review does not authorize a production change.

## Owner review — 2026-12-03

The owner approved this runbook for the documented application rollback and data recovery boundaries. Approval covers the written procedures only. No production rollback, controlled rehearsal, D1 restore, or production data change has been authorized or performed by this approval.

## Production components

| Component | Production resource |
|---|---|
| Frontend | Cloudflare Pages project `vansvriksh-web-production` |
| Frontend domain | `https://vansvriksh.vtrrk.in` |
| API | Cloudflare Worker `family-tree-api-production` |
| API domain | `https://api.vansvriksh.vtrrk.in` |
| Database | D1 `vansvriksh-production` |
| Photo storage | R2 `vansvriksh-person-photos-production` |
| Encrypted D1 backups | R2 `vansvriksh-d1-backups-production` |

Development resources are separate. Never point production at development D1/R2, or development at production resources, as a rollback shortcut.

## Principles

1. **Application rollback is not data rollback.** Reverting a Pages deployment or Worker version does not reverse D1 writes or schema migrations.
2. **Rollback frontend and API as a compatible pair.** A frontend/API mismatch can break authentication, routing or data operations. Identify the last known-good Pages deployment and Worker version before changing either.
3. **Do not automatically roll back D1.** Prefer a forward fix for additive/compatible schema changes. A destructive data recovery requires a separately approved recovery plan.
4. **Never use a backup restore as a routine code-deployment rollback.** D1 Time Travel and portable SQL restore can overwrite or replace production data.
5. **Preserve evidence.** Capture UTC timestamps, deployment IDs/version IDs, workflow runs, error symptoms and relevant Cloudflare/GitHub incident references. Do not copy session cookies, invitation tokens, family data or secrets into tickets.

## Severity and initial response

Treat the following as a release-blocking incident: widespread sign-in/API failure, cross-family data exposure, unauthorized role access, unexpected family/person/relationship mutation, data loss/corruption, or production frontend/API incompatibility that prevents safe use.

1. Stop further production promotion and pause any in-progress release workflow.
2. Record incident start time (UTC), reporter, affected domains/workflows, first observed symptoms and recent production deployments/migrations.
3. For suspected privacy or authorization exposure, restrict access or take the affected application path offline using the Cloudflare controls available to the owner. Do not continue testing with real family records.
4. Notify the owner through the established WhatsApp route; email fallback: `vtr.ravikumar@gmail.com`.
5. Decide whether this is an application release issue, a data-integrity issue, or both. Keep those tracks separate.

## Application rollback — Cloudflare Pages and Worker

Only the owner or an explicitly authorized operator may perform production rollback.

### Before rollback

- Identify the last known-good Pages production deployment and its commit/deployment ID.
- Identify the last known-good Worker deployment/version and its version ID or deployment timestamp.
- Confirm both versions are compatible with the current production D1 schema and with each other.
- Review the release's D1 migration list. Do not assume that rolling back code rolls back migrations.
- Confirm that the chosen rollback does not re-enable a known security vulnerability or restore an unsafe configuration.
- Record explicit owner approval for the exact Pages deployment and Worker version to restore.

### Roll back the frontend

1. Open the Cloudflare Pages project `vansvriksh-web-production`.
2. Locate the selected last known-good production deployment in deployment history.
3. Use the Cloudflare Pages deployment rollback action for that exact deployment.
4. Wait for Cloudflare to report the deployment active, then verify `https://vansvriksh.vtrrk.in`.
5. Confirm the page loads the intended production API URL; it must not fall back to `api-dev.vansvriksh.vtrrk.in`.

### Roll back the API Worker

1. Open the Cloudflare Worker `family-tree-api-production` in the Cloudflare dashboard.
2. Locate the selected last known-good deployment/version.
3. Use the Worker deployment/version rollback action for that exact version, after confirming compatibility with the current D1 schema and bindings.
4. Verify the production API health endpoint reports production environment and connected production D1.
5. Confirm production bindings still reference `vansvriksh-production` and `vansvriksh-person-photos-production`.

Do not run an improvised `wrangler rollback`, change Worker routes/domains, edit production secrets, or deploy a local build as an emergency shortcut unless the owner has approved the exact action and the operator has verified the command against the installed Wrangler version and target environment.

### Post-rollback smoke checks

- Production frontend loads and shows the correct environment.
- Google sign-in and sign-out work.
- API health returns HTTP 200, production environment and connected D1.
- A known authorized account can access only its expected family.
- Viewer remains read-only; Owner/Admin capabilities remain role-appropriate.
- People, relationships, biographies, memberships and roles remain present.
- Representative family tree renders.
- Portrait read/upload operations are checked only if the portrait release has been promoted; do not invent or run test writes against live family records.
- Monitor Worker errors, Pages deployment status and alert delivery for at least one normal observation window.
- Record the outcome and owner decision to reopen service.

If frontend and Worker rollback cannot be completed as a compatible pair, keep the affected feature/service restricted and escalate rather than accepting a partially rolled-back state.

## Data recovery — separate approval required

Use `docs/BACKUP_RECOVERY.md` for the exact Time Travel and encrypted SQL recovery procedures.

- For a recent accidental change, first assess the seven-day D1 Time Travel window and identify the precise recovery timestamp.
- Before any Time Travel restore, capture the current production bookmark and obtain explicit owner approval naming the production database ID, recovery timestamp and expected data-loss window.
- For portable SQL recovery, validate the encrypted backup and restore into a new disposable D1 database first. Reconcile integrity, foreign keys, table counts, families, people, relationships, memberships and roles.
- Prefer a new recovery database and controlled cutover where feasible. Never import an old SQL dump directly over live production as an exploratory step.
- A production restore/cutover requires its own written plan, maintenance window, explicit approval, verified backup and post-restore acceptance. Application rollback approval does not imply data-restore approval.

## Release preflight and rollback readiness

Before every production release, record:

- [ ] PR/commit and green CI run.
- [ ] Exact Pages deployment and Worker version currently live.
- [ ] Exact previous known-good Pages deployment and Worker version.
- [ ] Whether the release contains D1 migrations; migration compatibility and forward-fix plan.
- [ ] Verified current production backup or Time Travel recovery point, as appropriate.
- [ ] Owner approval for production promotion.
- [ ] Smoke-test owner and rollback decision-maker.
- [ ] Any user-visible impact and support message.

A release is not rollback-ready if the prior application versions are unknown, incompatible with the current schema, or unavailable.

## Incident closure

- Confirm the service is stable and authorization boundaries remain intact.
- Reconcile any data changes separately; do not infer data correctness from a successful health endpoint.
- Document timeline, root cause, affected components/users, rollback/recovery actions, data-loss assessment and follow-up work.
- Keep secrets, session cookies, invitation links and private family data out of incident reports.
- Review whether the incident requires notification to affected family members.
- Obtain owner approval before declaring the incident closed and resuming normal production releases.

## Boundaries and limitations

- This runbook documents the intended operator procedure; it does not prove that a rollback has been rehearsed.
- No production rollback, Time Travel restore, portable SQL restore, D1 migration or production write is performed by this document.
- Cloudflare dashboard labels and available deployment controls can change. The operator must verify the exact deployment/version and the current dashboard action before confirming rollback.
- Production D1 backup cadence, encryption, R2 retention and restore rehearsal are documented in `docs/BACKUP_RECOVERY.md`.
