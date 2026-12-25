-- Whose Eyes? categories made on the photo page, on top of the four that ship with the code.
-- `whose_eyes_people.topic` holds the id of either kind.
CREATE TABLE whose_eyes_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT
);
