# Production data reconciliation audit

## Purpose and scope

This package performs a read-only aggregate audit of the canonical fictional sample family in production. It compares expected fixture totals (one family, eight profiles, twelve relationships) and checks foreign keys, relationship endpoints, owner membership, ancestry cycles and date-precision field consistency. It never selects names, emails, biographies, profile IDs or other profile-level values, and it does not export or import family data.

This is not a production round-trip test. No production DML, DDL, migrations, restore, import or export is part of the procedure.

## Baseline gate

From the repository's workers/api directory, check the remote migration inventory first:

~~~sh
pnpm exec wrangler d1 migrations list vansvriksh-production --remote --env production
~~~

Stop if the applied/pending state differs from the documented baseline. On 2026-12-03, the owner confirmed migrations 0001–0015 applied and Wrangler reported no migrations pending.

## Run the read-only checks

Run each PRAGMA separately so a D1 restriction on one does not prevent the remaining checks:

~~~sh
pnpm exec wrangler d1 execute vansvriksh-production --remote --env production --command="PRAGMA integrity_check;"
pnpm exec wrangler d1 execute vansvriksh-production --remote --env production --command="PRAGMA foreign_key_check;"
~~~

Then execute the aggregate-only SQL file from workers/api:

~~~sh
pnpm exec wrangler d1 execute vansvriksh-production --remote --env production --file ../../docs/audits/PRODUCTION_DATA_RECONCILIATION.sql --json
~~~

If foreign_key_check returns rows, do not share raw rowids or identifiers; report only affected table names and violation counts. The SQL file's SELECT statements return counts/categories only and are scoped to families.is_sample=1.

## Results — 2026-12-03

- Wrangler remote migration inventory: no migrations pending; owner confirmed 0001–0015 applied.
- Schema inventory: all 22 migration-managed application tables and 24 named indexes matched migrations 0001–0015; no missing or unexpected named indexes were found. Invitation actor columns and expected partial unique indexes were present.
- Integrity check: remote D1 returned SQLITE_AUTH for PRAGMA integrity_check; this result is unavailable, not a pass.
- Foreign-key check: zero violation rows.
- Sample totals: 1 family, 8 profiles, 12 relationships, 5 memberships (1 owner, 4 viewers).
- Relationship types: 6 biological parent, 1 adoptive parent, 1 step-parent, 2 spouse, 1 partner, 1 sibling; these match the canonical sample fixture.
- Sample diagnostics: 0 missing/cross-family relationship endpoints, 0 self-relationships, 0 owner-membership mismatches, 0 inconsistent date-precision rows and 0 ancestry-cycle paths.
- Every SELECT returned rows_written=0 and changed_db=false. No names, emails, biographies or profile-level identifiers were retrieved for the report.

The owner separately confirmed that all eight sample profiles fit in the development preview tree view (PR #218). This is preview rendering evidence only. Because no production export/import round-trip was performed and production rendering was not verified in this audit, the production import/export reconciliation checklist item remains open.

## Interpretation

Matching sample counts and clean relationship/foreign-key diagnostics support the current production sample's structural integrity. They do not establish a full export/import round trip, production UI rendering, or database page-level integrity. Track those as separate evidence gaps.
