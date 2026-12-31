-- What an admin has changed about someone in the Whose Eyes? starter set, which ships with the
-- code: the category they were moved to, and new pictures for their first photo. `person_id` is
-- the id games use. NULL in a column means what the code ships still stands.
CREATE TABLE whose_eyes_starters (
  person_id TEXT PRIMARY KEY,
  topic TEXT,
  eyes_key TEXT UNIQUE,
  eyes BLOB,
  eyes_type TEXT,
  photo_key TEXT UNIQUE,
  photo BLOB,
  photo_type TEXT
);
