-- Browsers that have had the one game anyone can play without an account. Kept as a one-way code
-- of the browser's random guest ID, so this can't be matched to anything else, and for good: the
-- free game doesn't come back.
CREATE TABLE free_games (
  browser   TEXT PRIMARY KEY,   -- SHA-256 of the guest ID, in hex
  played_at INTEGER NOT NULL
);
