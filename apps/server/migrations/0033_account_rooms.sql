-- The room each signed-in player was last in, until they leave it or it closes, so they can go
-- back to it from any device they're signed in on.
CREATE TABLE account_rooms (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  joined_at INTEGER NOT NULL
);

CREATE INDEX account_rooms_code ON account_rooms (code);
