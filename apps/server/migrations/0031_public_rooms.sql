-- Public room discovery: rooms whose host turns on "Make Public" appear on /rooms.
ALTER TABLE live_rooms ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
ALTER TABLE live_rooms ADD COLUMN max_players INTEGER NOT NULL DEFAULT 20;
ALTER TABLE live_rooms ADD COLUMN late_join INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS live_rooms_public_idx ON live_rooms (is_public, online, updated_at);
