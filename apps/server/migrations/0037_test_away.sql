-- How often someone left a test's page while answering, and for how long, as their browser tells it.
ALTER TABLE test_attempts ADD COLUMN away_times INTEGER NOT NULL DEFAULT 0;
ALTER TABLE test_attempts ADD COLUMN away_seconds INTEGER NOT NULL DEFAULT 0;
