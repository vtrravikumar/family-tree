# D1 Backup and Recovery Runbook

Status: **Production backup automation and disposable restore rehearsal completed (2026-12-02).** Production restore remains a separately approved, destructive operation. See [Production Rollback](PRODUCTION_ROLLBACK.md) for application rollback and incident handling.

## Scope and production target

- Worker: family-tree-api-production
- D1 database: vansvriksh-production
- Production D1 database ID: 661c073a-20be-491c-bed0-104594e5c4cb
- Development database: vansvriksh-dev; never use it as a substitute for a production backup.
- Dedicated backup bucket: vansvriksh-d1-backups-production
- Existing photo buckets vansvriksh-person-photos-dev and vansvriksh-person-photos-production are not backup destinations and must remain untouched.

Backups contain personal family information. SQL exports are encrypted client-side with age before upload. The age private identity stays offline; only the public recipient is stored as a GitHub Actions repository variable.

## Backup policy

| Layer | Cadence | Retention | Implementation |
|---|---|---|---|
| D1 Time Travel | Continuous | 7 days | Cloudflare-managed |
| Weekly SQL export | Sunday 02:45 UTC | 56 days (8 weeks) | GitHub Actions to private R2 |
| Monthly archive | First Sunday of each month | 365 days | Same weekly export copied to monthly prefix |
| Pre-migration export | Manually before each approved production migration | 365 days | Manual workflow dispatch |
| Restore rehearsal | Quarterly | Keep latest evidence | Owner-operated disposable D1 rehearsal |

R2 lifecycle deletion is asynchronous; Cloudflare says objects are typically removed within 24 hours after expiry. These are retention targets, not exact deletion timestamps. See https://developers.cloudflare.com/r2/buckets/object-lifecycles/.

## One-time owner setup

The workflow uses separate Cloudflare API tokens rather than the general deployment token. It does not reference a protected GitHub Actions environment, so scheduled backups are not blocked by environment approval gates.

1. In Cloudflare, create a provisioning token with account-level Workers R2 Storage Write. It is used only once to create the dedicated bucket and lifecycle rules; do not grant D1, Workers deployment, Pages, DNS or unrelated permissions.
2. Create a separate recurring backup token with D1 Read and Workers R2 Storage Bucket Item Read and Write scoped only to the vansvriksh-d1-backups-production bucket. Do not grant account-wide R2 access to this recurring token.
3. In GitHub Settings → Secrets and variables → Actions → Repository secrets, add:
   - CLOUDFLARE_BACKUP_PROVISION_TOKEN: the one-time bucket provisioning token.
   - CLOUDFLARE_BACKUP_API_TOKEN: the restricted recurring backup token.
   - CLOUDFLARE_ACCOUNT_ID: use the existing repository secret if already configured; otherwise add it. Keep these as repository secrets so scheduled backups are not blocked by deployment-environment approval rules.
4. Generate an age key pair on a trusted local machine:

       age-keygen -o vansvriksh-backup-age-identity.txt
       age-keygen -y vansvriksh-backup-age-identity.txt

5. Keep the private identity file in two secure offline locations (for example, an encrypted offline drive and a password manager). Never commit it or paste it into chat.
6. In GitHub Settings → Secrets and variables → Actions → Variables, add BACKUP_AGE_RECIPIENT containing the public age1... recipient printed by the second command.
7. The workflow is restricted to main and does not use a protected deployment environment, so unattended scheduled backups can run even if production deployments require approval.

The runner receives only the public age recipient and cannot decrypt backups. Losing the private identity means losing the ability to decrypt all backups.

## Provision the dedicated R2 bucket

After this workflow is merged to main and the GitHub setup above is complete:

1. Open Actions → Production D1 Backup to R2.
2. Select branch main, operation provision.
3. Enter approval phrase PROVISION-VANSVRIKSH-BACKUPS and run.
4. Confirm the bucket and all three lifecycle rules are reported. Confirm public r2.dev access is disabled and no custom domain is attached.

Only vansvriksh-d1-backups-production is created. The Worker, D1 schema, photo buckets and application data are not modified.

## Run a backup

The scheduled workflow runs every Sunday at 02:45 UTC (08:15 IST). On the first Sunday of each month, it writes the same encrypted export to the monthly archive prefix as well.

For a manual backup, including a pre-migration backup:

1. Open Actions → Production D1 Backup to R2 and select main.
2. Choose operation backup and backup kind weekly, monthly or pre-migration.
3. Enter approval phrase BACKUP-PRODUCTION-D1 and run.
4. Confirm success and verify the encrypted object and manifest were read back and checksum-verified.

The workflow checks the production database name and ID before export. It never exports the development database. The SQL dump is encrypted before upload, and the runner removes its temporary plaintext export at the end of the job.

## Restore and recovery

### Recent accidental change: D1 Time Travel

Time Travel restore overwrites production in place and is destructive.

1. Declare an incident and pause application writes using an approved operational procedure.
2. Identify a recovery timestamp within the seven-day Time Travel window.
3. Retrieve and record the current production bookmark immediately before restore.
4. Obtain explicit owner approval for the exact database and bookmark.
5. Restore only after approval, preserving the returned previous_bookmark.
6. Verify application health, Google sign-in, family access, memberships/roles, people, relationships, biographies and representative tree rendering before reopening writes.

### Portable SQL backup: disposable D1 restore rehearsal

Keep the age private identity offline. Perform this from a trusted local machine with Wrangler authenticated to the correct Cloudflare account. Never put the private key or decrypted SQL in the repository.

1. Download the encrypted object and manifest from R2:

       pnpm exec wrangler r2 object get vansvriksh-d1-backups-production/weekly/YYYY/MM/FILE.sql.age --remote --file backup.sql.age
       pnpm exec wrangler r2 object get vansvriksh-d1-backups-production/weekly/YYYY/MM/FILE.sql.age.manifest.json --remote --file backup.manifest.json

2. Verify the encrypted file hash against encrypted_sha256 in the manifest.
3. Decrypt locally and verify the plaintext hash:

       age --decrypt --identity vansvriksh-backup-age-identity.txt --output backup.sql backup.sql.age
       sha256sum backup.sql

4. Create a disposable D1 database in APAC with a unique name such as vansvriksh-restore-rehearsal-YYYYMMDD. Never use vansvriksh-production.
5. Import the SQL export:

       pnpm exec wrangler d1 execute vansvriksh-restore-rehearsal-YYYYMMDD --remote --file backup.sql

6. Verify SQLite integrity and foreign-key consistency:

       pnpm exec wrangler d1 execute vansvriksh-restore-rehearsal-YYYYMMDD --remote --command "PRAGMA integrity_check;"
       pnpm exec wrangler d1 execute vansvriksh-restore-rehearsal-YYYYMMDD --remote --command "PRAGMA foreign_key_check;"
       pnpm exec wrangler d1 execute vansvriksh-restore-rehearsal-YYYYMMDD --remote --command "SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name;"

7. Reconcile table row counts, family/person/relationship integrity, memberships and roles. Compare the restored schema against the source migration set.
8. Delete only the disposable database after successful validation. Confirm its exact name before deletion. Never run rehearsal import or cleanup against production.
9. Securely delete the local plaintext SQL after recording the result.

### Production restore from a portable SQL backup

A production restore is a separate change with separate approval. Prepare a recovery plan, confirm the exact target database ID, create and validate a new recovery database where feasible, and plan a controlled cutover. Never import a backup SQL file directly into the live production database as an exploratory action.

## Backup execution evidence — 2026-12-03

- R2 bucket provisioning succeeded on 2026-12-01 in [workflow run 46674654341](https://github.com/vtrravikumar/family-tree/actions/runs/46674654341).
- The first manual backup attempt on 2026-12-02, [workflow run 46819740268](https://github.com/vtrravikumar/family-tree/actions/runs/46819740268), failed at the production D1 export step with Cloudflare API authentication error 10000. Encryption and upload steps were skipped; runner cleanup succeeded.
- The manual rerun, [workflow run 46820695426](https://github.com/vtrravikumar/family-tree/actions/runs/46820695426), succeeded. D1 export, age encryption, manifest creation, R2 upload, read-back checksum verification and plaintext cleanup all passed. This was a manual `workflow_dispatch` run, not a scheduled run.
- No scheduled execution appears in workflow history as of 2026-12-03. The configured schedule is Sundays at 02:45 UTC (08:15 IST); the next expected run is 2026-12-06 at 02:45 UTC. On 2026-12-03, the owner waived scheduled-run observation as a v1.0.0 release gate. Continue observing the schedule as routine operations and record the first successful scheduled run; its absence does not reverse the release decision.

## Safety rules

- Never store plaintext SQL exports, private age identities, API tokens or family data in GitHub.
- Keep two secure offline copies of the age private identity.
- Keep the recurring backup token scoped to D1 Read and R2 Bucket Item Write for the dedicated backup bucket only. The provisioning token is used only to create that bucket and its lifecycle rules.
- Never enable public r2.dev access or attach a public custom domain to the backup bucket.
- Never delete the last known-good backup while rotating or testing.
- Never run a Time Travel restore, production import, cutover or destructive production data change without separate explicit approval.
- Verify the database name and ID before every remote command.
- Record backup timestamp, object path, encrypted and plaintext checksums, export size, operator, workflow run and restore-rehearsal evidence.

## Backup log template

| Field | Value |
|---|---|
| Backup timestamp (UTC) | |
| Database name and ID | |
| Backup type | |
| R2 object path | |
| SQL and ciphertext SHA-256 | |
| SQL / ciphertext size | |
| Encryption | age |
| Storage privacy check | |
| Workflow run | |
| Restore rehearsal date and result | |

## Completion checklist

- [x] Dedicated Cloudflare API tokens provisioned separately for one-time R2 setup and recurring backup operations, with scoped permissions.
- [x] Age key pair generated; private identity retained offline in two secure locations.
- [x] Repository Actions secrets CLOUDFLARE_BACKUP_PROVISION_TOKEN and CLOUDFLARE_BACKUP_API_TOKEN configured.
- [x] Repository Actions variable BACKUP_AGE_RECIPIENT configured.
- [x] Dedicated private R2 backup bucket provisioned.
- [x] Lifecycle rules verified: weekly 56 days, monthly 365 days, pre-migration 365 days.
- [x] First production D1 export encrypted, uploaded and read-back checksum verified.
- [x] First disposable D1 restore rehearsal completed and owner-confirmed validation passed.
- [x] Owner is the production decision-maker; support/incident contact is WhatsApp with email fallback at vtr.ravikumar@gmail.com. Application/data rollback approval is described in [PRODUCTION_ROLLBACK.md](PRODUCTION_ROLLBACK.md).
- [x] Owner decision (2026-12-03): no independent second cloud copy for the current controlled beta; retain the private encrypted R2 backups plus seven-day D1 Time Travel. Revisit if recovery objectives or risk change.
