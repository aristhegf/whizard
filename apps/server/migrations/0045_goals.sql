-- The team's goals for each year, and the daily totals they're measured against. Each quarter's
-- number is where the year should have got to by its end, so q4 is the goal for the year.
CREATE TABLE goals (
  year       INTEGER NOT NULL,
  metric     TEXT NOT NULL,      -- GOAL_METRICS in @whizard/protocol
  q1         INTEGER NOT NULL,
  q2         INTEGER NOT NULL,
  q3         INTEGER NOT NULL,
  q4         INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (year, metric)
);

-- Totals that can't be worked out afterwards (accounts, paying members, followers), one a day.
CREATE TABLE metric_days (
  metric TEXT NOT NULL,
  day    TEXT NOT NULL,          -- UTC, as in daily_counts
  value  INTEGER NOT NULL,
  PRIMARY KEY (metric, day)
);

-- What the team does to get there, every day or every week, and who did it each time.
CREATE TABLE goal_tasks (
  id         INTEGER PRIMARY KEY,
  metric     TEXT NOT NULL,      -- the goal it's for
  title      TEXT NOT NULL,
  every      TEXT NOT NULL CHECK (every IN ('day', 'week')),
  created_at INTEGER NOT NULL
);

CREATE TABLE goal_task_done (
  task_id INTEGER NOT NULL REFERENCES goal_tasks (id) ON DELETE CASCADE,
  period  TEXT NOT NULL,         -- the UTC day, or the week's Monday
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  done_at INTEGER NOT NULL,
  PRIMARY KEY (task_id, period)
);

-- A list to start from; admins change it on the page.
INSERT INTO goal_tasks (metric, title, every, created_at) VALUES
  ('visitors', 'Share a room link in one group chat', 'day', 0),
  ('instagram', 'Post on Instagram', 'day', 0),
  ('instagram', 'Reply to comments and messages', 'day', 0),
  ('tiktok', 'Post on TikTok', 'day', 0),
  ('youtube', 'Post a YouTube Short', 'day', 0),
  ('x', 'Post on X and reply to five people', 'day', 0),
  ('games', 'Host a game night anyone can join', 'week', 0),
  ('accounts', 'Ask five players to bring a friend', 'week', 0),
  ('pro', 'Message four churches, schools or groups about Pro', 'week', 0),
  ('instagram', 'Type in the follower counts', 'week', 0);
