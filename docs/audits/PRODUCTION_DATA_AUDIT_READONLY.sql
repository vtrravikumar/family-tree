-- Vansvriksh production data-integrity audit.
-- READ ONLY: this file contains PRAGMA integrity_check / foreign_key_check
-- and SELECT statements only. Do not add DML or DDL to this file.
--
-- Run only against the configured remote production D1 after reviewing the
-- companion docs/audits/PRODUCTION_DATA_RECONCILIATION.md instructions.

PRAGMA integrity_check;
PRAGMA foreign_key_check;

-- Table inventory (helps identify which optional schema generations exist).
SELECT name
FROM sqlite_master
WHERE type = 'table'
  AND name NOT LIKE 'sqlite_%'
ORDER BY name;

-- Aggregate row counts only; no names, emails, biographies or other PII.
SELECT 'users' AS table_name, COUNT(*) AS row_count FROM users
UNION ALL SELECT 'families', COUNT(*) FROM families
UNION ALL SELECT 'family_members', COUNT(*) FROM family_members
UNION ALL SELECT 'persons', COUNT(*) FROM persons
UNION ALL SELECT 'relationships', COUNT(*) FROM relationships
UNION ALL SELECT 'invitations', COUNT(*) FROM invitations
UNION ALL SELECT 'auth_sessions', COUNT(*) FROM auth_sessions
UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs
UNION ALL SELECT 'platform_super_admins', COUNT(*) FROM platform_super_admins
UNION ALL SELECT 'platform_audit_logs', COUNT(*) FROM platform_audit_logs
UNION ALL SELECT 'api_rate_limits', COUNT(*) FROM api_rate_limits
UNION ALL SELECT 'media', COUNT(*) FROM media
UNION ALL SELECT 'historical_sources', COUNT(*) FROM historical_sources
UNION ALL SELECT 'tree_layouts', COUNT(*) FROM tree_layouts
UNION ALL SELECT 'share_links', COUNT(*) FROM share_links
UNION ALL SELECT 'person_identity_links', COUNT(*) FROM person_identity_links
UNION ALL SELECT 'person_identity_claims', COUNT(*) FROM person_identity_claims
UNION ALL SELECT 'sample_family_dismissals', COUNT(*) FROM sample_family_dismissals
ORDER BY table_name;

-- Per-family reconciliation counts. Family IDs are opaque; family names are
-- intentionally omitted from the output.
SELECT
  f.id AS family_id,
  (SELECT COUNT(*) FROM family_members fm WHERE fm.family_id = f.id) AS member_count,
  (SELECT COUNT(*) FROM persons p WHERE p.family_id = f.id) AS people_count,
  (SELECT COUNT(*) FROM relationships r WHERE r.family_id = f.id) AS relationship_count,
  (SELECT COUNT(*) FROM invitations i WHERE i.family_id = f.id) AS invitation_count,
  (SELECT COUNT(*) FROM audit_logs a WHERE a.family_id = f.id) AS audit_event_count
FROM families f
ORDER BY f.id;

-- Every family owner must also have exactly one owner membership.
SELECT
  f.id AS family_id,
  (SELECT COUNT(*) FROM family_members fm
   WHERE fm.family_id = f.id AND fm.user_id = f.owner_user_id AND fm.role = 'owner') AS owner_membership_count,
  (SELECT COUNT(*) FROM family_members fm
   WHERE fm.family_id = f.id AND fm.role = 'owner') AS owner_role_count
FROM families f
WHERE
  (SELECT COUNT(*) FROM family_members fm
   WHERE fm.family_id = f.id AND fm.user_id = f.owner_user_id AND fm.role = 'owner') <> 1
  OR
  (SELECT COUNT(*) FROM family_members fm
   WHERE fm.family_id = f.id AND fm.role = 'owner') <> 1;

-- Relationship endpoints must exist in the same family. Composite foreign
-- keys should enforce this; this query gives a direct, readable diagnostic.
SELECT
  r.family_id,
  r.id AS relationship_id,
  CASE
    WHEN p_from.id IS NULL THEN 'missing_from_person'
    WHEN p_to.id IS NULL THEN 'missing_to_person'
    WHEN p_from.family_id <> r.family_id THEN 'from_person_wrong_family'
    WHEN p_to.family_id <> r.family_id THEN 'to_person_wrong_family'
  END AS problem
FROM relationships r
LEFT JOIN persons p_from ON p_from.id = r.from_person_id
LEFT JOIN persons p_to ON p_to.id = r.to_person_id
WHERE p_from.id IS NULL OR p_to.id IS NULL
   OR p_from.family_id <> r.family_id OR p_to.family_id <> r.family_id;

-- Detect duplicate relationship rows, including spouse edges stored in
-- opposite directions (the unique index alone is direction-sensitive).
SELECT
  family_id,
  relationship_type,
  CASE WHEN relationship_type = 'spouse'
       THEN MIN(from_person_id, to_person_id) ELSE from_person_id END AS person_a,
  CASE WHEN relationship_type = 'spouse'
       THEN MAX(from_person_id, to_person_id) ELSE to_person_id END AS person_b,
  COUNT(*) AS duplicate_count
FROM relationships
GROUP BY family_id, relationship_type,
         CASE WHEN relationship_type = 'spouse'
              THEN MIN(from_person_id, to_person_id) ELSE from_person_id END,
         CASE WHEN relationship_type = 'spouse'
              THEN MAX(from_person_id, to_person_id) ELSE to_person_id END
HAVING COUNT(*) > 1;

-- Detect cycles in the ancestry graph across all three parent relationship
-- types. The recursion stops at the first repeated person on each path and
-- has a 100-edge guard to bound work on malformed data.
WITH RECURSIVE ancestry(
  family_id, start_person_id, current_person_id, path, cycle_found, depth
) AS (
  SELECT
    family_id,
    from_person_id,
    to_person_id,
    '|' || from_person_id || '|' || to_person_id || '|',
    CASE WHEN from_person_id = to_person_id THEN 1 ELSE 0 END,
    1
  FROM relationships
  WHERE relationship_type IN ('biological_parent', 'adoptive_parent', 'step_parent')
  UNION ALL
  SELECT
    a.family_id,
    a.start_person_id,
    r.to_person_id,
    a.path || r.to_person_id || '|',
    CASE WHEN instr(a.path, '|' || r.to_person_id || '|') > 0 THEN 1 ELSE 0 END,
    a.depth + 1
  FROM ancestry a
  JOIN relationships r
    ON r.family_id = a.family_id
   AND r.from_person_id = a.current_person_id
   AND r.relationship_type IN ('biological_parent', 'adoptive_parent', 'step_parent')
  WHERE a.cycle_found = 0
    AND a.depth < 100
)
SELECT DISTINCT family_id, start_person_id, current_person_id AS repeated_person_id
FROM ancestry
WHERE cycle_found = 1
LIMIT 100;

-- Date precision/value combinations should agree with the schema CHECK rules.
SELECT family_id, id AS person_id, 'birth' AS date_field
FROM persons
WHERE
  (birth_date_kind = 'exact' AND (birth_exact_date IS NULL OR birth_year IS NOT NULL OR birth_range_start_year IS NOT NULL OR birth_range_end_year IS NOT NULL))
  OR (birth_date_kind IN ('year', 'approximate_year') AND (birth_year IS NULL OR birth_exact_date IS NOT NULL OR birth_range_start_year IS NOT NULL OR birth_range_end_year IS NOT NULL))
  OR (birth_date_kind = 'range' AND (birth_range_start_year IS NULL OR birth_range_end_year IS NULL OR birth_range_start_year > birth_range_end_year OR birth_exact_date IS NOT NULL OR birth_year IS NOT NULL))
  OR (birth_date_kind = 'unknown' AND (birth_exact_date IS NOT NULL OR birth_year IS NOT NULL OR birth_range_start_year IS NOT NULL OR birth_range_end_year IS NOT NULL))
UNION ALL
SELECT family_id, id, 'death'
FROM persons
WHERE
  (death_date_kind = 'exact' AND (death_exact_date IS NULL OR death_year IS NOT NULL OR death_range_start_year IS NOT NULL OR death_range_end_year IS NOT NULL))
  OR (death_date_kind IN ('year', 'approximate_year') AND (death_year IS NULL OR death_exact_date IS NOT NULL OR death_range_start_year IS NOT NULL OR death_range_end_year IS NOT NULL))
  OR (death_date_kind = 'range' AND (death_range_start_year IS NULL OR death_range_end_year IS NULL OR death_range_start_year > death_range_end_year OR death_exact_date IS NOT NULL OR death_year IS NOT NULL))
  OR (death_date_kind = 'unknown' AND (death_exact_date IS NOT NULL OR death_year IS NOT NULL OR death_range_start_year IS NOT NULL OR death_range_end_year IS NOT NULL));

-- A living profile should not carry a recorded death date. This is a
-- diagnostic, not a data mutation.
SELECT family_id, id AS person_id, death_date_kind
FROM persons
WHERE life_status = 'alive' AND death_date_kind <> 'unknown';

-- The family privacy invariant is private-only.
SELECT id AS family_id, privacy
FROM families
WHERE privacy <> 'private';
