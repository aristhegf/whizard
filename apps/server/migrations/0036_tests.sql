-- Pro is sold by how many people it's for: 50 for one monthly price, 100 for two, and so on.
ALTER TABLE pro_memberships ADD COLUMN people INTEGER NOT NULL DEFAULT 50;

-- Tests by link. The questions are copied in when the test is made, so editing or deleting the
-- bank afterwards can't change a test people are taking.
CREATE TABLE tests (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  note TEXT,
  source_name TEXT NOT NULL,
  -- JSON: [{ prompt, choices (the right one first), explanation }]
  questions TEXT NOT NULL,
  question_count INTEGER NOT NULL,
  -- NULL: no time limit
  minutes INTEGER,
  -- NULL: stays open
  closes_at INTEGER,
  -- nothing, score or answers
  shows TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX tests_owner ON tests (owner_id, created_at);

-- One person's try at a test. No account: a name they typed, and a secret kept in their browser.
CREATE TABLE test_attempts (
  id TEXT PRIMARY KEY,
  test_id TEXT NOT NULL REFERENCES tests (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- The name in lower case: one try each.
  name_key TEXT NOT NULL,
  secret TEXT NOT NULL,
  -- Decides the order of their questions and choices.
  seed INTEGER NOT NULL,
  -- JSON: the choice picked for each question, in their order
  answers TEXT NOT NULL,
  answered INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  -- NULL: no limit
  ends_at INTEGER,
  submitted_at INTEGER,
  UNIQUE (test_id, name_key)
);
