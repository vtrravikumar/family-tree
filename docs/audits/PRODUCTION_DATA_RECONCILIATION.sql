-- Read-only aggregate audit of the canonical fictional sample family.
-- Run PRAGMA integrity_check and PRAGMA foreign_key_check separately as described
-- in PRODUCTION_DATA_RECONCILIATION.md; this file intentionally emits only counts.

SELECT
  (SELECT COUNT(*) FROM families WHERE is_sample=1) AS sample_families,
  (SELECT COUNT(*) FROM persons p JOIN families f ON f.id=p.family_id WHERE f.is_sample=1) AS profiles,
  (SELECT COUNT(*) FROM relationships r JOIN families f ON f.id=r.family_id WHERE f.is_sample=1) AS relationships,
  (SELECT COUNT(*) FROM family_members m JOIN families f ON f.id=m.family_id WHERE f.is_sample=1) AS memberships;

SELECT r.relationship_type, COUNT(*) AS relationship_count
FROM relationships r JOIN families f ON f.id=r.family_id
WHERE f.is_sample=1
GROUP BY r.relationship_type
ORDER BY r.relationship_type;

SELECT m.role, COUNT(*) AS member_count
FROM family_members m JOIN families f ON f.id=m.family_id
WHERE f.is_sample=1
GROUP BY m.role
ORDER BY m.role;

SELECT
  COALESCE(SUM(CASE WHEN p1.id IS NULL OR p2.id IS NULL THEN 1 ELSE 0 END),0) AS missing_or_cross_family_endpoints,
  COALESCE(SUM(CASE WHEN r.from_person_id=r.to_person_id THEN 1 ELSE 0 END),0) AS self_relationships
FROM relationships r JOIN families f ON f.id=r.family_id
LEFT JOIN persons p1 ON p1.id=r.from_person_id AND p1.family_id=r.family_id
LEFT JOIN persons p2 ON p2.id=r.to_person_id AND p2.family_id=r.family_id
WHERE f.is_sample=1;

SELECT COUNT(*) AS owner_membership_mismatches
FROM families f
WHERE f.is_sample=1
  AND NOT EXISTS (
    SELECT 1 FROM family_members m
    WHERE m.family_id=f.id AND m.user_id=f.owner_user_id AND m.role='owner'
  );

SELECT
  COALESCE(SUM(CASE WHEN
    (p.birth_date_kind='exact' AND (p.birth_exact_date IS NULL OR p.birth_year IS NOT NULL OR p.birth_range_start_year IS NOT NULL OR p.birth_range_end_year IS NOT NULL)) OR
    (p.birth_date_kind IN ('year','approximate_year') AND (p.birth_year IS NULL OR p.birth_exact_date IS NOT NULL OR p.birth_range_start_year IS NOT NULL OR p.birth_range_end_year IS NOT NULL)) OR
    (p.birth_date_kind='range' AND (p.birth_range_start_year IS NULL OR p.birth_range_end_year IS NULL OR p.birth_exact_date IS NOT NULL OR p.birth_year IS NOT NULL)) OR
    (p.birth_date_kind='unknown' AND (p.birth_exact_date IS NOT NULL OR p.birth_year IS NOT NULL OR p.birth_range_start_year IS NOT NULL OR p.birth_range_end_year IS NOT NULL)) OR
    (p.death_date_kind='exact' AND (p.death_exact_date IS NULL OR p.death_year IS NOT NULL OR p.death_range_start_year IS NOT NULL OR p.death_range_end_year IS NOT NULL)) OR
    (p.death_date_kind IN ('year','approximate_year') AND (p.death_year IS NULL OR p.death_exact_date IS NOT NULL OR p.death_range_start_year IS NOT NULL OR p.death_range_end_year IS NOT NULL)) OR
    (p.death_date_kind='range' AND (p.death_range_start_year IS NULL OR p.death_range_end_year IS NULL OR p.death_exact_date IS NOT NULL OR p.death_year IS NOT NULL)) OR
    (p.death_date_kind='unknown' AND (p.death_exact_date IS NOT NULL OR p.death_year IS NOT NULL OR p.death_range_start_year IS NOT NULL OR p.death_range_end_year IS NOT NULL))
  THEN 1 ELSE 0 END),0) AS invalid_date_precision_rows
FROM persons p JOIN families f ON f.id=p.family_id
WHERE f.is_sample=1;

WITH RECURSIVE walk(start_id,current_id,path,cycle) AS (
  SELECT r.from_person_id,r.to_person_id,','||r.from_person_id||','||r.to_person_id||',',0
  FROM relationships r JOIN families f ON f.id=r.family_id
  WHERE f.is_sample=1 AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent')
  UNION ALL
  SELECT w.start_id,r.to_person_id,w.path||r.to_person_id||',',
         CASE WHEN instr(w.path,','||r.to_person_id||',')>0 THEN 1 ELSE 0 END
  FROM walk w JOIN relationships r ON r.from_person_id=w.current_id
  JOIN families f ON f.id=r.family_id
  WHERE f.is_sample=1 AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent')
    AND w.cycle=0 AND length(w.path)<4096
)
SELECT COUNT(*) AS parent_cycle_paths FROM walk WHERE cycle=1;
