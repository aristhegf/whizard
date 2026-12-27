-- How hard each Whose Eyes? person is to name: easy, medium, hard or insane. `person_id` is the
-- id games use, for the starter set and uploads alike. No row means it hasn't been set.
CREATE TABLE whose_eyes_difficulty (
  person_id TEXT PRIMARY KEY,
  difficulty TEXT NOT NULL,
  set_at INTEGER NOT NULL,
  set_by TEXT NOT NULL
);
