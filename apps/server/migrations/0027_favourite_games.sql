-- Games a signed-in player has marked as a favourite: a catalogue game id (`logic`, `jigsaw`) or
-- a quiz topic as `quiz:<topicId>` (`quiz:bible`). Newest first is read by created_at.
CREATE TABLE favourite_games (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_id)
);

CREATE INDEX favourite_games_newest ON favourite_games (user_id, created_at DESC);
