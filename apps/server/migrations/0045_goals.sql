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
