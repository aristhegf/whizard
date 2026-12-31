-- Tracks how many free trials a non-Pro viewer (signed-in account `u:<id>` or browser guest
-- `g:<id>`) has used on Pro-gated games such as Seek & Find, regardless of whether they hosted
-- or joined an invited room.
CREATE TABLE IF NOT EXISTS game_trials (
  viewer TEXT NOT NULL,
  game_id TEXT NOT NULL,
  trials_used INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (viewer, game_id)
);
