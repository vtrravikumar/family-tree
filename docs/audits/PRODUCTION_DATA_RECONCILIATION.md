# Production D1 data reconciliation audit

This is a read-only audit package for the `vansvriksh-production` D1 database. Run it only after the production migration list matches the expected baseline in `docs/PRODUCTION_READINESS.md`. Stop if the applied migration state differs or the docs disagree; resolve the baseline first.

## Safety and execution

- Use `workers/api/wrangler.toml`, environment `production`, database `vansvriksh-production`.
- First run `pnpm --filter @family-tree/api exec wrangler d1 migrations list vansvriksh-production --env production --remote` and compare the full applied list with the authoritative documented baseline.
- Execute only `PRODUCTION_DATA_RECONCILIATION.sql`. It contains the two requested PRAGMAs and `SELECT` statements only.
- Do not run migrations, DML, DDL, imports, restores, exports, or any other writes.
- Cloudflare may reject remote `PRAGMA integrity_check` with `SQLITE_AUTH`; record the exact result and do not substitute a write or restore operation.
- Capture aggregate counts and diagnostic check names/counts only. Do not copy, log, or report names, emails, biographies, free text, credentials, or other personal data. For `foreign_key_check`, report only the number of returned violation rows; do not publish identifying row values.
- If the migration baseline differs or remains ambiguous, stop before executing the SQL file.

## Reporting

Record the date/time and Wrangler version; repository branch and commit; configured database name and ID; documented expected migration baseline; observed migration-list result; whether the baseline matched; integrity-check result; foreign-key violation count; table aggregate counts; diagnostic counts; and any limitations. Keep output files out of the repository if Wrangler includes row values beyond these aggregates.
