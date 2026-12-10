-- Whose Eyes? people added by admins, on top of the starter set that ships with the code. Each
-- has two pictures, the strip of eyes shown while players guess and the whole photo shown at the
-- reveal, served under unrelated random keys so neither key gives the other (or the name) away.
CREATE TABLE IF NOT EXISTS whose_eyes_people (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  name TEXT NOT NULL,
  -- Every name that counts, the display name first, as a JSON array.
  answers TEXT NOT NULL,
  author TEXT NOT NULL,
  license TEXT NOT NULL,
  license_url TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  eyes_key TEXT NOT NULL UNIQUE,
  eyes BLOB NOT NULL,
  eyes_type TEXT NOT NULL,
  photo_key TEXT NOT NULL UNIQUE,
  photo BLOB NOT NULL,
  photo_type TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT
);

CREATE INDEX IF NOT EXISTS whose_eyes_people_topic ON whose_eyes_people (topic);
