-- The team's targets for each quarter, and the daily totals they're measured against.
CREATE TABLE goals (
  quarter    TEXT NOT NULL,      -- e.g. 2027-Q1
  metric     TEXT NOT NULL,      -- GOAL_METRICS in @whizard/protocol
  target     INTEGER NOT NULL,
  owner      TEXT NOT NULL DEFAULT '',
  plan       TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (quarter, metric)
);

-- Totals that can't be worked out afterwards (accounts, paying members, followers), one a day.
CREATE TABLE metric_days (
  metric TEXT NOT NULL,
  day    TEXT NOT NULL,          -- UTC, as in daily_counts
  value  INTEGER NOT NULL,
  PRIMARY KEY (metric, day)
);
