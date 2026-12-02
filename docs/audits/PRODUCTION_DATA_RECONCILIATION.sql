-- Vansvriksh production data reconciliation (read-only).
-- Run only after independently confirming the documented production migration baseline.
-- This file intentionally returns counts and opaque keys only; do not add personal columns.
PRAGMA integrity_check;
PRAGMA foreign_key_check;

-- Aggregate table counts. No row-level personal data is returned.
WITH counts(entity, row_count) AS (
  VALUES
    ('families', (SELECT COUNT(*) FROM families)),
    ('users', (SELECT COUNT(*) FROM users)),
    ('family_members', (SELECT COUNT(*) FROM family_members)),
    ('persons', (SELECT COUNT(*) FROM persons)),
    ('relationships', (SELECT COUNT(*) FROM relationships)),
    ('invitations', (SELECT COUNT(*) FROM invitations)),
    ('media', (SELECT COUNT(*) FROM media)),
    ('historical_sources', (SELECT COUNT(*) FROM historical_sources)),
    ('tree_layouts', (SELECT COUNT(*) FROM tree_layouts)),
    ('share_links', (SELECT COUNT(*) FROM share_links)),
    ('audit_logs', (SELECT COUNT(*) FROM audit_logs)),
    ('auth_sessions', (SELECT COUNT(*) FROM auth_sessions)),
    ('platform_super_admins', (SELECT COUNT(*) FROM platform_super_admins)),
    ('platform_audit_logs', (SELECT COUNT(*) FROM platform_audit_logs)),
    ('person_identity_links', (SELECT COUNT(*) FROM person_identity_links)),
    ('person_identity_claims', (SELECT COUNT(*) FROM person_identity_claims)),
    ('api_rate_limits', (SELECT COUNT(*) FROM api_rate_limits)),
    ('sample_family_dismissals', (SELECT COUNT(*) FROM sample_family_dismissals)),
    ('person_photo_cleanup', (SELECT COUNT(*) FROM person_photo_cleanup)),
    ('platform_settings', (SELECT COUNT(*) FROM platform_settings)),
    ('family_bridges', (SELECT COUNT(*) FROM family_bridges)),
    ('profile_change_notifications', (SELECT COUNT(*) FROM profile_change_notifications))
)
SELECT entity, row_count FROM counts ORDER BY entity;

-- Data integrity diagnostics: aggregate counts only.
WITH checks(check_name, issue_count) AS (
  VALUES
    ('relationship_endpoint_family_mismatch', (SELECT COUNT(*) FROM relationships r LEFT JOIN persons f ON f.id=r.from_person_id AND f.family_id=r.family_id LEFT JOIN persons t ON t.id=r.to_person_id AND t.family_id=r.family_id WHERE f.id IS NULL OR t.id IS NULL)),
    ('family_owner_membership_mismatch', (SELECT COUNT(*) FROM families f LEFT JOIN family_members fm ON fm.family_id=f.id AND fm.user_id=f.owner_user_id AND fm.role='owner' WHERE fm.user_id IS NULL)),
    ('family_member_owner_without_family_owner', (SELECT COUNT(*) FROM family_members fm JOIN families f ON f.id=fm.family_id WHERE fm.role='owner' AND fm.user_id<>f.owner_user_id)),
    ('identity_link_family_person_mismatch', (SELECT COUNT(*) FROM person_identity_links l LEFT JOIN persons p ON p.id=l.person_id AND p.family_id=l.family_id WHERE p.id IS NULL)),
    ('identity_claim_family_person_mismatch', (SELECT COUNT(*) FROM person_identity_claims c LEFT JOIN persons p ON p.id=c.person_id AND p.family_id=c.family_id WHERE p.id IS NULL)),
    ('family_bridge_endpoint_mismatch', (SELECT COUNT(*) FROM family_bridges b LEFT JOIN persons aa ON aa.id=b.anchor_a_person_id AND aa.family_id=b.family_a_id LEFT JOIN persons ab ON ab.id=b.anchor_b_person_id AND ab.family_id=b.family_b_id LEFT JOIN persons ca ON ca.id=b.connector_a_person_id AND ca.family_id=b.family_a_id LEFT JOIN persons cb ON cb.id=b.connector_b_person_id AND cb.family_id=b.family_b_id WHERE aa.id IS NULL OR ab.id IS NULL OR ca.id IS NULL OR cb.id IS NULL))
)
SELECT check_name, issue_count FROM checks ORDER BY check_name;

-- Relationship type distribution: aggregate counts only.
SELECT relationship_type, COUNT(*) AS row_count
FROM relationships
GROUP BY relationship_type
ORDER BY relationship_type;

-- Count distinct family-scoped people participating in ancestry cycles across
-- biological, adoptive and step-parent edges. Returns only one aggregate count.
WITH RECURSIVE ancestry(family_id, start_person_id, next_person_id) AS (
  SELECT family_id, from_person_id, to_person_id
  FROM relationships
  WHERE relationship_type IN ('biological_parent', 'adoptive_parent', 'step_parent')
  UNION
  SELECT a.family_id, a.start_person_id, r.to_person_id
  FROM ancestry a
  JOIN relationships r
    ON r.family_id = a.family_id
   AND r.from_person_id = a.next_person_id
  WHERE r.relationship_type IN ('biological_parent', 'adoptive_parent', 'step_parent')
)
SELECT COUNT(DISTINCT start_person_id) AS people_in_ancestry_cycles
FROM ancestry
WHERE start_person_id = next_person_id;
