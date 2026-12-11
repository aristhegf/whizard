-- More photos of a Whose Eyes? person, added by admins: for anyone, the starter set's people
-- included. A game shows one of a person's photos, picked at random: their own (the starter
-- set's, or the one they were added with) or one of these. Each has the same two pictures as a
-- person, under their own unrelated random keys. `person_id` is the person's id as games know
-- it ("whose-eyes-music-tiwa-savage", "whose-eyes-up-…"); the topic rides along so a game can
-- load its topic's photos in one go.
CREATE TABLE IF NOT EXISTS whose_eyes_photos (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  eyes_key TEXT NOT NULL UNIQUE,
  eyes BLOB NOT NULL,
  eyes_type TEXT NOT NULL,
  photo_key TEXT NOT NULL UNIQUE,
  photo BLOB NOT NULL,
  photo_type TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT
);

CREATE INDEX IF NOT EXISTS whose_eyes_photos_person ON whose_eyes_photos (person_id);
CREATE INDEX IF NOT EXISTS whose_eyes_photos_topic ON whose_eyes_photos (topic);
