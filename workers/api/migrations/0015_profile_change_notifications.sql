-- Notify the account linked to a person when another family member edits that profile.
CREATE TABLE profile_change_notifications (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL,
  recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK(event_type = 'profile_updated'),
  created_at TEXT NOT NULL,
  read_at TEXT,
  FOREIGN KEY(person_id, family_id) REFERENCES persons(id, family_id) ON DELETE CASCADE
);

CREATE INDEX profile_change_notifications_recipient
  ON profile_change_notifications(recipient_user_id, read_at, created_at DESC);
